/**
 * ============================================================================
 * Stage 9+ — Dynamic Businesses, Gangs, Roles & Business Logs Module
 * ============================================================================
 * - /create-business & /create-gang (Admin+): auto-creates Role + Text + Voice
 *   + Business Logs channel (visible to Owner, Co-Boss/Manager, Staff & Admins)
 * - /org rename | hire | fire | promote | list | delete
 * - POST /api/orgs/sync-member (in-game RSG job/gang -> Discord role sync)
 * - POST /api/orgs/log (in-game business logs -> 📋-<business>-logs)
 * - Weekly inactive owner check & license reminder
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');

function slugify(name) {
  return String(name || 'org')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'org';
}

async function logOrgEvent(ctx, org, { actorId = null, targetId = null, action, summary, colorKey = 'parchment' }) {
  await ctx.pool.query(
    `INSERT INTO wh_org_logs (org_id, actor_id, target_id, action, summary) VALUES (?, ?, ?, ?, ?)`,
    [org.id, actorId, targetId, action, summary.slice(0, 512)]
  );

  if (org.log_channel_id) {
    const logCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
    if (logCh && logCh.isTextBased()) {
      await logCh
        .send({
          embeds: [
            createEmbed(ctx.settings, {
              title: `📋 ${org.name.toUpperCase()} — ${action.toUpperCase()}`,
              description: summary,
              colorKey,
            }),
          ],
        })
        .catch(() => {});
    }
  }
}

async function getMemberRank(pool, orgId, discordId) {
  const [rows] = await pool.query(
    `SELECT rank_role FROM wh_org_members WHERE org_id = ? AND discord_id = ? LIMIT 1`,
    [orgId, discordId]
  );
  return rows[0]?.rank_role || null;
}

async function canManageOrg(ctx, org, member) {
  if (ctx.perms.isAdmin(member)) return { ok: true, rank: 'admin' };
  if (org.owner_discord_id === member.id) return { ok: true, rank: 'owner' };
  const rank = await getMemberRank(ctx.pool, org.id, member.id);
  if (rank && ['owner', 'coboss', 'manager'].includes(rank)) {
    return { ok: true, rank };
  }
  return { ok: false, rank: null };
}

async function createOrgCore(ctx, { guild, orgType, name, ownerMember, rsgKey = null, createdBy }) {
  const slug = slugify(name);
  const isBiz = orgType === 'business';
  const parentCat = isBiz ? ctx.config.categories.businesses : ctx.config.categories.camps_and_gangs;
  const leadRoleKey = isBiz ? 'business_owner' : 'gang_leader';
  const emojiPrefix = isBiz ? '🏪' : '🔥';

  // 1. Create dedicated Discord role
  const orgRole = await guild.roles.create({
    name,
    colors: { primaryColor: isBiz ? '#C9A227' : '#8B5A2B' },
    mentionable: true,
    reason: `Created ${orgType}: ${name}`,
  });

  if (ctx.config.roles[leadRoleKey]) {
    await ownerMember.roles.add(ctx.config.roles[leadRoleKey]).catch(() => {});
  }
  await ownerMember.roles.add(orgRole.id).catch(() => {});

  const baseOverwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: orgRole.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
      ],
    },
    ...(['owner', 'head_admin', 'admin']
      .map((k) => ctx.config.roles[k])
      .filter(Boolean)
      .map((rid) => ({
        id: rid,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers],
      }))),
    ...(ctx.config.botRoleId
      ? [{
          id: ctx.config.botRoleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageMessages],
        }]
      : []),
  ];

  // 2. Private Text + Voice channels
  const textCh = await guild.channels.create({
    name: `${emojiPrefix}-${slug}`,
    type: ChannelType.GuildText,
    parent: parentCat,
    permissionOverwrites: baseOverwrites,
    reason: `${orgType} OOC channel`,
  });

  const voiceCh = await guild.channels.create({
    name: `${emojiPrefix} ${name}`.slice(0, 90),
    type: ChannelType.GuildVoice,
    parent: parentCat,
    permissionOverwrites: baseOverwrites,
    reason: `${orgType} voice channel`,
  });

  // 3. Business Logs channel (Owner + Co-Boss/Manager + Staff + Admins)
  let logCh = null;
  if (isBiz) {
    const logOverwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: ownerMember.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
      ...((ctx.settings.roleGroups?.staff || [])
        .map((k) => ctx.config.roles[k])
        .filter(Boolean)
        .map((rid) => ({
          id: rid,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
        }))),
      ...(ctx.config.botRoleId
        ? [{ id: ctx.config.botRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels] }]
        : []),
    ];

    logCh = await guild.channels.create({
      name: `📋-${slug}-logs`,
      type: ChannelType.GuildText,
      parent: parentCat,
      permissionOverwrites: logOverwrites,
      reason: `Business logs for ${name}`,
    });
  }

  // 4. Registry post
  const regKey = isBiz ? 'business_registry' : 'gang_registry';
  const regCh = await ctx.client.channels.fetch(ctx.config.channels[regKey]).catch(() => null);
  let regMsgId = null;
  if (regCh && regCh.isTextBased()) {
    const msg = await regCh.send({
      embeds: [
        createEmbed(ctx.settings, {
          title: `${isBiz ? '📒' : '🔥'} ${name.toUpperCase()}`,
          description: `${isBiz ? 'Proprietor' : 'Leader'}: <@${ownerMember.id}>\nRole: <@&${orgRole.id}>`,
          colorKey: isBiz ? 'gold' : 'leather',
        }),
      ],
    });
    regMsgId = msg.id;
  }

  // 5. Save to DB
  const [res] = await ctx.pool.query(
    `INSERT INTO wh_orgs (org_type, name, rsg_key, owner_discord_id, role_id, text_channel_id, voice_channel_id, log_channel_id, registry_message_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [orgType, name, rsgKey ? rsgKey.toLowerCase() : null, ownerMember.id, orgRole.id, textCh.id, voiceCh.id, logCh?.id || null, regMsgId]
  );
  const orgId = res.insertId;

  await ctx.pool.query(
    `INSERT INTO wh_org_members (org_id, discord_id, rank_role, hired_by) VALUES (?, ?, 'owner', ?)`,
    [orgId, ownerMember.id, createdBy]
  );

  const [[orgRow]] = await ctx.pool.query('SELECT * FROM wh_orgs WHERE id = ?', [orgId]);
  await logOrgEvent(ctx, orgRow, {
    actorId: createdBy,
    targetId: ownerMember.id,
    action: 'created',
    summary: `Created **${name}** (${orgType}) with owner <@${ownerMember.id}>.`,
    colorKey: 'sage',
  });

  await ctx.logger.log(
    'admin',
    {
      title: `${orgType.toUpperCase()} CREATED — ${name}`,
      description: `Owner: <@${ownerMember.id}>\nRole: <@&${orgRole.id}>\nAdmin: <@${createdBy}>`,
      colorKey: 'gold',
    },
    { actorId: createdBy, targetId: ownerMember.id, action: `create_${orgType}` }
  );

  return orgRow;
}

module.exports = {
  name: 'orgs',

  async init(ctx) {
    // Weekly license reminder & 14-day inactive owner check (Mondays 10:00 UTC)
    cron.schedule('0 10 * * 1', async () => {
      if (!ctx.client.isReady()) return;
      const bizOwnersCh = await ctx.client.channels.fetch(ctx.config.channels.business_owners).catch(() => null);
      if (bizOwnersCh && bizOwnersCh.isTextBased()) {
        await bizOwnersCh
          .send({
            embeds: [
              infoEmbed(
                ctx.settings,
                '📒 WEEKLY BUSINESS LICENSE NOTICE',
                'Business Owners: keep your staff roster updated with `/org hire` / `/org fire` and ensure your business remains active in town.'
              ),
            ],
          })
          .catch(() => {});
      }

      const [stale] = await ctx.pool.query(
        `SELECT o.id, o.org_type, o.name, o.owner_discord_id, l.last_seen
         FROM wh_orgs o
         LEFT JOIN wh_player_links l ON l.discord_id = o.owner_discord_id
         WHERE o.active = 1 AND (l.last_seen IS NULL OR l.last_seen <= DATE_SUB(NOW(), INTERVAL 14 DAY))`
      );
      if (stale.length > 0) {
        const staffChat = await ctx.client.channels.fetch(ctx.config.channels.staff_chat).catch(() => null);
        if (staffChat && staffChat.isTextBased()) {
          const lines = stale.map((s) => `• **${s.name}** (${s.org_type}) — Owner <@${s.owner_discord_id}>`).join('\n');
          await staffChat
            .send({
              embeds: [warnEmbed(ctx.settings, 'INACTIVE BUSINESS / GANG OWNERS (14D+)', lines.slice(0, 3800))],
            })
            .catch(() => {});
        }
      }
    });
  },

  registerRoutes(app, ctx) {
    // In-game RSG job/gang -> Discord org role sync
    app.post('/api/orgs/sync-member', async (req, res) => {
      const { discordId, jobName, gangName } = req.body || {};
      if (!discordId) return res.status(400).json({ ok: false, error: 'Missing discordId' });

      const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
      const member = await guild.members.fetch(String(discordId)).catch(() => null);
      if (!member) return res.json({ ok: true, synced: [] });

      const [orgs] = await ctx.pool.query(`SELECT * FROM wh_orgs WHERE active = 1 AND rsg_key IS NOT NULL`);
      const jobKey = jobName ? String(jobName).toLowerCase() : null;
      const gangKey = gangName ? String(gangName).toLowerCase() : null;
      const synced = [];

      for (const org of orgs) {
        const matches =
          (org.org_type === 'business' && jobKey && org.rsg_key === jobKey) ||
          (org.org_type === 'gang' && gangKey && org.rsg_key === gangKey);

        if (matches) {
          if (!member.roles.cache.has(org.role_id)) {
            await member.roles.add(org.role_id, `In-game ${org.org_type} sync (${org.rsg_key})`).catch(() => {});
            await ctx.pool.query(
              `INSERT IGNORE INTO wh_org_members (org_id, discord_id, rank_role) VALUES (?, ?, 'member')`,
              [org.id, member.id]
            );
            await logOrgEvent(ctx, org, {
              targetId: member.id,
              action: 'ingame_sync_add',
              summary: `<@${member.id}> gained role via in-game ${org.org_type} (\`${org.rsg_key}\`).`,
              colorKey: 'sage',
            });
          }
          synced.push(org.name);
        }
      }
      res.json({ ok: true, synced });
    });

    // In-game business logs (e.g. boss menu deposit/withdraw/hire/fire)
    app.post('/api/orgs/log', async (req, res) => {
      const { rsgKey, actorDiscordId, actorName, action, summary } = req.body || {};
      if (!rsgKey || !summary) return res.status(400).json({ ok: false, error: 'Missing rsgKey or summary' });
      const [rows] = await ctx.pool.query(
        `SELECT * FROM wh_orgs WHERE active = 1 AND rsg_key = ? LIMIT 1`,
        [String(rsgKey).toLowerCase()]
      );
      if (!rows[0]) return res.status(404).json({ ok: false, error: 'Org not found' });

      await logOrgEvent(ctx, rows[0], {
        actorId: actorDiscordId || null,
        action: action || 'ingame',
        summary: `${actorName ? `**${actorName}**: ` : ''}${summary}`,
        colorKey: 'gold',
      });
      res.json({ ok: true });
    });

    // Fetch orgs + members + logs for in-game GUI
    app.get('/api/orgs/for-player/:discordId', async (req, res) => {
      const discordId = String(req.params.discordId);
      const [orgs] = await ctx.pool.query(
        `SELECT o.*, m.rank_role
         FROM wh_orgs o
         JOIN wh_org_members m ON m.org_id = o.id
         WHERE o.active = 1 AND m.discord_id = ?
         ORDER BY o.org_type, o.name`,
        [discordId]
      );
      for (const org of orgs) {
        const [members] = await ctx.pool.query(
          `SELECT discord_id, rank_role FROM wh_org_members WHERE org_id = ? ORDER BY FIELD(rank_role, 'owner', 'coboss', 'manager', 'member')`,
          [org.id]
        );
        const [logs] = await ctx.pool.query(
          `SELECT action, summary, created_at FROM wh_org_logs WHERE org_id = ? ORDER BY id DESC LIMIT 10`,
          [org.id]
        );
        org.members = members;
        org.logs = logs;
      }
      res.json({ ok: true, orgs });
    });

    // Handle in-game ox_lib GUI actions (create, hire, fire, promote, rename)
    app.post('/api/orgs/gui-action', async (req, res) => {
      const { action, actorDiscordId, orgId, orgType, name, rsgKey, targetDiscordId, rank } = req.body || {};
      if (!actorDiscordId || !action) return res.status(400).json({ ok: false, error: 'Missing actorDiscordId or action' });

      const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
      const actorMember = await guild.members.fetch(String(actorDiscordId)).catch(() => null);
      if (!actorMember) return res.status(403).json({ ok: false, error: 'Actor not in Discord server' });

      if (action === 'create') {
        if (!ctx.perms.isAdmin(actorMember)) return res.status(403).json({ ok: false, error: 'Admin+ required' });
        const ownerMember = await guild.members.fetch(String(targetDiscordId)).catch(() => null);
        if (!ownerMember || !name) return res.status(400).json({ ok: false, error: 'Invalid owner or name' });
        const org = await createOrgCore(ctx, {
          guild,
          orgType: orgType === 'gang' ? 'gang' : 'business',
          name: String(name).trim(),
          ownerMember,
          rsgKey: rsgKey ? String(rsgKey).trim() : null,
          createdBy: actorMember.id,
        });
        return res.json({ ok: true, org });
      }

      const [[org]] = await ctx.pool.query('SELECT * FROM wh_orgs WHERE id = ? AND active = 1 LIMIT 1', [Number(orgId)]);
      if (!org) return res.status(404).json({ ok: false, error: 'Organization not found' });

      const perm = await canManageOrg(ctx, org, actorMember);
      if (!perm.ok) return res.status(403).json({ ok: false, error: 'Insufficient org permissions' });

      const role = await guild.roles.fetch(org.role_id).catch(() => null);

      if (action === 'rename') {
        if (perm.rank === 'manager') return res.status(403).json({ ok: false, error: 'Only Owner, Co-Boss, or Admin+ can rename' });
        const newName = String(name || '').trim();
        if (!newName) return res.status(400).json({ ok: false, error: 'Missing new name' });
        const newSlug = slugify(newName);
        const emojiPrefix = org.org_type === 'business' ? '🏪' : '🔥';
        if (role) await role.setName(newName).catch(() => {});
        const tCh = await ctx.client.channels.fetch(org.text_channel_id).catch(() => null);
        if (tCh) await tCh.setName(`${emojiPrefix}-${newSlug}`).catch(() => {});
        if (org.voice_channel_id) {
          const vCh = await ctx.client.channels.fetch(org.voice_channel_id).catch(() => null);
          if (vCh) await vCh.setName(`${emojiPrefix} ${newName}`.slice(0, 90)).catch(() => {});
        }
        if (org.log_channel_id) {
          const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
          if (lCh) await lCh.setName(`📋-${newSlug}-logs`).catch(() => {});
        }
        await ctx.pool.query('UPDATE wh_orgs SET name = ? WHERE id = ?', [newName, org.id]);
        await logOrgEvent(ctx, { ...org, name: newName }, { actorId: actorMember.id, action: 'renamed', summary: `Renamed to **${newName}** via in-game GUI by <@${actorMember.id}>.`, colorKey: 'gold' });
        return res.json({ ok: true });
      }

      const targetMember = targetDiscordId ? await guild.members.fetch(String(targetDiscordId)).catch(() => null) : null;
      if (!targetMember) return res.status(404).json({ ok: false, error: 'Target not in Discord' });

      if (action === 'hire' || action === 'promote') {
        const nextRank = ['member', 'manager', 'coboss'].includes(rank) ? rank : 'member';
        if (nextRank === 'coboss' && !['owner', 'admin'].includes(perm.rank)) {
          return res.status(403).json({ ok: false, error: 'Only Owner or Admin+ can assign Co-Boss' });
        }
        if (role) await targetMember.roles.add(role.id).catch(() => {});
        await ctx.pool.query(
          `INSERT INTO wh_org_members (org_id, discord_id, rank_role, hired_by) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rank_role = VALUES(rank_role)`,
          [org.id, targetMember.id, nextRank, actorMember.id]
        );
        if (org.log_channel_id) {
          const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
          if (lCh) {
            if (['manager', 'coboss'].includes(nextRank)) await lCh.permissionOverwrites.edit(targetMember.id, { ViewChannel: true, ReadMessageHistory: true }).catch(() => {});
            else await lCh.permissionOverwrites.delete(targetMember.id).catch(() => {});
          }
        }
        await logOrgEvent(ctx, org, { actorId: actorMember.id, targetId: targetMember.id, action, summary: `<@${targetMember.id}> set to **${nextRank}** via in-game GUI by <@${actorMember.id}>.`, colorKey: 'sage' });
        return res.json({ ok: true });
      }

      if (action === 'fire') {
        if (targetMember.id === org.owner_discord_id) return res.status(400).json({ ok: false, error: 'Cannot fire owner' });
        if (role) await targetMember.roles.remove(role.id).catch(() => {});
        await ctx.pool.query('DELETE FROM wh_org_members WHERE org_id = ? AND discord_id = ?', [org.id, targetMember.id]);
        if (org.log_channel_id) {
          const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
          if (lCh) await lCh.permissionOverwrites.delete(targetMember.id).catch(() => {});
        }
        await logOrgEvent(ctx, org, { actorId: actorMember.id, targetId: targetMember.id, action: 'fired', summary: `<@${targetMember.id}> removed via in-game GUI by <@${actorMember.id}>.`, colorKey: 'blood_red' });
        return res.json({ ok: true });
      }

      res.status(400).json({ ok: false, error: 'Unknown action' });
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('create-business')
        .setDescription('Admin+: create a business with role, OOC channels, logs channel, and registry')
        .addStringOption((o) => o.setName('name').setDescription('Business name').setRequired(true))
        .addUserOption((o) => o.setName('owner').setDescription('Business owner').setRequired(true))
        .addStringOption((o) => o.setName('rsg_job').setDescription('Optional RSG job name for in-game auto-sync')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const name = interaction.options.getString('name', true).trim();
        const owner = interaction.options.getMember('owner');
        const rsgJob = interaction.options.getString('rsg_job')?.trim() || null;
        if (!owner) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Owner not found.')], flags: MessageFlags.Ephemeral });

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const org = await createOrgCore(ctx, {
          guild: interaction.guild,
          orgType: 'business',
          name,
          ownerMember: owner,
          rsgKey: rsgJob,
          createdBy: interaction.user.id,
        });
        return interaction.editReply({
          embeds: [
            successEmbed(
              ctx.settings,
              'BUSINESS CREATED',
              `**${org.name}** is ready!\nRole: <@&${org.role_id}>\nOOC Chat: <#${org.text_channel_id}>\nVoice: <#${org.voice_channel_id}>\nLogs: <#${org.log_channel_id}>`
            ),
          ],
        });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('create-gang')
        .setDescription('Admin+: create a gang with role, OOC channels, and registry')
        .addStringOption((o) => o.setName('name').setDescription('Gang name').setRequired(true))
        .addUserOption((o) => o.setName('leader').setDescription('Gang leader').setRequired(true))
        .addStringOption((o) => o.setName('rsg_gang').setDescription('Optional RSG gang name for in-game auto-sync')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const name = interaction.options.getString('name', true).trim();
        const leader = interaction.options.getMember('leader');
        const rsgGang = interaction.options.getString('rsg_gang')?.trim() || null;
        if (!leader) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Leader not found.')], flags: MessageFlags.Ephemeral });

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const org = await createOrgCore(ctx, {
          guild: interaction.guild,
          orgType: 'gang',
          name,
          ownerMember: leader,
          rsgKey: rsgGang,
          createdBy: interaction.user.id,
        });
        return interaction.editReply({
          embeds: [
            successEmbed(
              ctx.settings,
              'GANG CREATED',
              `**${org.name}** is ready!\nRole: <@&${org.role_id}>\nOOC Chat: <#${org.text_channel_id}>\nVoice: <#${org.voice_channel_id}>`
            ),
          ],
        });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('org')
        .setDescription('Manage businesses and gangs (hire, fire, promote, rename)')
        .addSubcommand((s) =>
          s
            .setName('hire')
            .setDescription('Hire / recruit a member into your business or gang')
            .addRoleOption((o) => o.setName('org_role').setDescription('Business or Gang role').setRequired(true))
            .addUserOption((o) => o.setName('user').setDescription('Member to hire').setRequired(true))
            .addStringOption((o) =>
              o
                .setName('rank')
                .setDescription('Org rank')
                .addChoices({ name: 'Employee / Member', value: 'member' }, { name: 'Manager', value: 'manager' }, { name: 'Co-Boss', value: 'coboss' })
            )
        )
        .addSubcommand((s) =>
          s
            .setName('fire')
            .setDescription('Remove a member from your business or gang')
            .addRoleOption((o) => o.setName('org_role').setDescription('Business or Gang role').setRequired(true))
            .addUserOption((o) => o.setName('user').setDescription('Member to remove').setRequired(true))
        )
        .addSubcommand((s) =>
          s
            .setName('promote')
            .setDescription('Change a member rank (Employee / Manager / Co-Boss)')
            .addRoleOption((o) => o.setName('org_role').setDescription('Business or Gang role').setRequired(true))
            .addUserOption((o) => o.setName('user').setDescription('Target member').setRequired(true))
            .addStringOption((o) =>
              o
                .setName('rank')
                .setDescription('New rank')
                .setRequired(true)
                .addChoices({ name: 'Employee / Member', value: 'member' }, { name: 'Manager', value: 'manager' }, { name: 'Co-Boss', value: 'coboss' })
            )
        )
        .addSubcommand((s) =>
          s
            .setName('rename')
            .setDescription('Rename a business or gang (updates role, channels & registry)')
            .addRoleOption((o) => o.setName('org_role').setDescription('Business or Gang role').setRequired(true))
            .addStringOption((o) => o.setName('new_name').setDescription('New name').setRequired(true))
        )
        .addSubcommand((s) => s.setName('list').setDescription('List all active businesses and gangs'))
        .addSubcommand((s) =>
          s
            .setName('delete')
            .setDescription('Admin+: dissolve a business or gang')
            .addRoleOption((o) => o.setName('org_role').setDescription('Business or Gang role').setRequired(true))
        ),

      async execute(interaction, ctx) {
        const sub = interaction.options.getSubcommand();

        if (sub === 'list') {
          const [rows] = await ctx.pool.query(
            `SELECT o.org_type, o.name, o.owner_discord_id, o.role_id, COUNT(m.discord_id) AS members
             FROM wh_orgs o
             LEFT JOIN wh_org_members m ON m.org_id = o.id
             WHERE o.active = 1
             GROUP BY o.id
             ORDER BY o.org_type, o.name`
          );
          const desc =
            rows.map((r) => `• **${r.name}** (${r.org_type}) — <@&${r.role_id}> | Lead: <@${r.owner_discord_id}> | Members: **${r.members}**`).join('\n') ||
            'No businesses or gangs registered yet.';
          return interaction.reply({
            embeds: [createEmbed(ctx.settings, { title: '📒 REGISTERED BUSINESSES & GANGS', description: desc.slice(0, 4000), colorKey: 'parchment' })],
            flags: MessageFlags.Ephemeral,
          });
        }

        const role = interaction.options.getRole('org_role', true);
        const [[org]] = await ctx.pool.query('SELECT * FROM wh_orgs WHERE role_id = ? AND active = 1 LIMIT 1', [role.id]);
        if (!org) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT AN ORG ROLE', 'That role is not a registered business or gang.')], flags: MessageFlags.Ephemeral });
        }

        const perm = await canManageOrg(ctx, org, interaction.member);
        if (!perm.ok) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Only the Owner, Co-Boss, Manager, or Admin+ can manage this.')], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'delete') {
          if (!ctx.perms.isAdmin(interaction.member)) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required to dissolve.')], flags: MessageFlags.Ephemeral });
          }
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          for (const chId of [org.text_channel_id, org.voice_channel_id, org.log_channel_id]) {
            if (chId) {
              const ch = await ctx.client.channels.fetch(chId).catch(() => null);
              if (ch) await ch.delete('Org dissolved').catch(() => {});
            }
          }
          await role.delete('Org dissolved').catch(() => {});
          await ctx.pool.query('UPDATE wh_orgs SET active = 0 WHERE id = ?', [org.id]);
          return interaction.editReply({ embeds: [infoEmbed(ctx.settings, 'DISSOLVED', `Dissolved **${org.name}**.`)] });
        }

        if (sub === 'rename') {
          if (perm.rank === 'manager') {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Only Owner, Co-Boss, or Admin+ can rename.')], flags: MessageFlags.Ephemeral });
          }
          const newName = interaction.options.getString('new_name', true).trim();
          const newSlug = slugify(newName);
          const emojiPrefix = org.org_type === 'business' ? '🏪' : '🔥';

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          await role.setName(newName, `Renamed by ${interaction.user.tag}`).catch(() => {});
          const textCh = await ctx.client.channels.fetch(org.text_channel_id).catch(() => null);
          if (textCh) await textCh.setName(`${emojiPrefix}-${newSlug}`).catch(() => {});
          if (org.voice_channel_id) {
            const vCh = await ctx.client.channels.fetch(org.voice_channel_id).catch(() => null);
            if (vCh) await vCh.setName(`${emojiPrefix} ${newName}`.slice(0, 90)).catch(() => {});
          }
          if (org.log_channel_id) {
            const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
            if (lCh) await lCh.setName(`📋-${newSlug}-logs`).catch(() => {});
          }
          if (org.registry_message_id) {
            const regKey = org.org_type === 'business' ? 'business_registry' : 'gang_registry';
            const regCh = await ctx.client.channels.fetch(ctx.config.channels[regKey]).catch(() => null);
            const regMsg = regCh ? await regCh.messages.fetch(org.registry_message_id).catch(() => null) : null;
            if (regMsg) {
              await regMsg.edit({
                embeds: [
                  createEmbed(ctx.settings, {
                    title: `${org.org_type === 'business' ? '📒' : '🔥'} ${newName.toUpperCase()}`,
                    description: `${org.org_type === 'business' ? 'Proprietor' : 'Leader'}: <@${org.owner_discord_id}>\nRole: <@&${org.role_id}>`,
                    colorKey: org.org_type === 'business' ? 'gold' : 'leather',
                  }),
                ],
              }).catch(() => {});
            }
          }

          await ctx.pool.query('UPDATE wh_orgs SET name = ? WHERE id = ?', [newName, org.id]);
          const updatedOrg = { ...org, name: newName };
          await logOrgEvent(ctx, updatedOrg, {
            actorId: interaction.user.id,
            action: 'renamed',
            summary: `Renamed from **${org.name}** to **${newName}** by <@${interaction.user.id}>.`,
            colorKey: 'gold',
          });
          return interaction.editReply({ embeds: [successEmbed(ctx.settings, 'RENAMED', `Renamed **${org.name}** → **${newName}**.`)] });
        }

        const target = interaction.options.getMember('user');
        if (!target) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Member not found.')], flags: MessageFlags.Ephemeral });

        if (sub === 'hire') {
          const rank = interaction.options.getString('rank') || 'member';
          if (rank === 'coboss' && !['owner', 'admin'].includes(perm.rank)) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Only Owner or Admin+ can assign Co-Boss.')], flags: MessageFlags.Ephemeral });
          }
          await target.roles.add(org.role_id, `Hired to ${org.name} by ${interaction.user.tag}`).catch(() => {});
          await ctx.pool.query(
            `INSERT INTO wh_org_members (org_id, discord_id, rank_role, hired_by)
             VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rank_role = VALUES(rank_role)`,
            [org.id, target.id, rank, interaction.user.id]
          );
          if (org.log_channel_id && ['manager', 'coboss'].includes(rank)) {
            const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
            if (lCh) await lCh.permissionOverwrites.edit(target.id, { ViewChannel: true, ReadMessageHistory: true }).catch(() => {});
          }
          await logOrgEvent(ctx, org, {
            actorId: interaction.user.id,
            targetId: target.id,
            action: 'hired',
            summary: `<@${target.id}> hired as **${rank}** by <@${interaction.user.id}>.`,
            colorKey: 'sage',
          });
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'HIRED', `<@${target.id}> joined **${org.name}** as **${rank}**.`)], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'fire') {
          if (target.id === org.owner_discord_id) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT ALLOWED', 'Cannot fire the owner.')], flags: MessageFlags.Ephemeral });
          }
          await target.roles.remove(org.role_id, `Removed from ${org.name} by ${interaction.user.tag}`).catch(() => {});
          await ctx.pool.query(`DELETE FROM wh_org_members WHERE org_id = ? AND discord_id = ?`, [org.id, target.id]);
          if (org.log_channel_id) {
            const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
            if (lCh) await lCh.permissionOverwrites.delete(target.id).catch(() => {});
          }
          await logOrgEvent(ctx, org, {
            actorId: interaction.user.id,
            targetId: target.id,
            action: 'fired',
            summary: `<@${target.id}> removed by <@${interaction.user.id}>.`,
            colorKey: 'blood_red',
          });
          return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'REMOVED', `Removed <@${target.id}> from **${org.name}**.`)], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'promote') {
          const rank = interaction.options.getString('rank', true);
          if (rank === 'coboss' && !['owner', 'admin'].includes(perm.rank)) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Only Owner or Admin+ can promote to Co-Boss.')], flags: MessageFlags.Ephemeral });
          }
          await ctx.pool.query(
            `INSERT INTO wh_org_members (org_id, discord_id, rank_role, hired_by)
             VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rank_role = VALUES(rank_role)`,
            [org.id, target.id, rank, interaction.user.id]
          );
          if (org.log_channel_id) {
            const lCh = await ctx.client.channels.fetch(org.log_channel_id).catch(() => null);
            if (lCh) {
              if (['manager', 'coboss'].includes(rank)) {
                await lCh.permissionOverwrites.edit(target.id, { ViewChannel: true, ReadMessageHistory: true }).catch(() => {});
              } else {
                await lCh.permissionOverwrites.delete(target.id).catch(() => {});
              }
            }
          }
          await logOrgEvent(ctx, org, {
            actorId: interaction.user.id,
            targetId: target.id,
            action: 'rank_change',
            summary: `<@${target.id}> set to **${rank}** by <@${interaction.user.id}>.`,
            colorKey: 'gold',
          });
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'RANK UPDATED', `<@${target.id}> is now **${rank}** in **${org.name}**.`)], flags: MessageFlags.Ephemeral });
        }
      },
    },
  ],
};
