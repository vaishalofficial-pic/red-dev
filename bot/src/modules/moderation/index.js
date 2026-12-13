/**
 * ============================================================================
 * Stage 5 — Moderation Sync Module (V2)
 * ============================================================================
 * - Single source of truth in `wh_moderation` (MOD-0001 case numbers)
 * - /warn, /kick, /ban, /unban, /timeout, /history
 * - Wall of Shame integration + txAdmin event sync (/api/moderation/txadmin)
 * ============================================================================
 */

'use strict';

const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { createEmbed, notifyEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');
const { nextNumber } = require('../../utils/numbering');
const { t } = require('../../utils/i18n');

function extractDiscordId(input) {
  if (!input) return null;
  const m = String(input).trim().match(/^(?:<@!?)?(\d{17,20})>?$/);
  return m ? m[1] : null;
}

function parseDurationMinutes(raw) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  if (['perm', 'permanent', '0', 'forever'].includes(s)) return null;
  const m = s.match(/^(\d+)\s*(m|min|h|hr|d|day|w|wk)?$/);
  if (!m) return NaN;
  const val = Number(m[1]);
  const unit = m[2] || 'm';
  if (unit.startsWith('m')) return val;
  if (unit.startsWith('h')) return val * 60;
  if (unit.startsWith('d')) return val * 1440;
  if (unit.startsWith('w')) return val * 10080;
  return val;
}

async function apply(ctx, {
  action,
  targetDiscordId = null,
  targetCitizenId = null,
  staffDiscordId = null,
  staffName = null,
  reason,
  publicReason = null,
  durationMinutes = null,
  ticketNumber = null,
  isPrivate = false,
  discordBan = false,
  source = 'discord',
}) {
  const caseNumber = await nextNumber(ctx.pool, 'MOD', 'MOD', 4);
  const expiresAtSql =
    action === 'ban' && durationMinutes && durationMinutes > 0
      ? new Date(Date.now() + durationMinutes * 60_000)
      : null;

  const [res] = await ctx.pool.query(
    `INSERT INTO wh_moderation
     (case_number, action, target_discord_id, target_citizenid, staff_discord_id, staff_name, reason, public_reason, ticket_number, duration_minutes, expires_at, active, is_private, discord_ban, pushed_ingame, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    [
      caseNumber,
      action,
      targetDiscordId,
      targetCitizenId,
      staffDiscordId,
      staffName,
      reason,
      publicReason || reason,
      ticketNumber,
      durationMinutes,
      expiresAtSql,
      isPrivate ? 1 : 0,
      discordBan ? 1 : 0,
      source === 'discord' ? 0 : 1,
      source,
    ]
  );

  const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
  const member = targetDiscordId && guild ? await guild.members.fetch(targetDiscordId).catch(() => null) : null;

  // DM player in their language
  if (targetDiscordId) {
    const user = member?.user || (await ctx.client.users.fetch(targetDiscordId).catch(() => null));
    if (user) {
      const extra =
        action === 'ban'
          ? expiresAtSql
            ? `\n**Expires:** <t:${Math.floor(expiresAtSql.getTime() / 1000)}:F>`
            : '\n**Duration:** Permanent'
          : '';
      await user
        .send({
          embeds: [
            notifyEmbed(ctx.settings, {
              title: t(member || 'en', 'mod.dm_title', { action: action.toUpperCase() }),
              summary: `Case **${caseNumber}**`,
              details: t(member || 'en', 'mod.dm_body', { action, reason: publicReason || reason, extra }),
              nextSteps: 'If you believe this was a mistake, open a Ban Appeal or Telegram in the Telegraph Office.',
              colorKey: action === 'ban' ? 'blood_red' : 'gold',
            }),
          ],
        })
        .catch(() => {});
    }
  }

  // Optional Discord guild ban
  if (action === 'ban' && discordBan && targetDiscordId && guild) {
    await guild.members.ban(targetDiscordId, { reason: `${caseNumber}: ${reason}` }).catch(() => {});
  }

  // Log to log_moderation
  await ctx.logger.log(
    'moderation',
    {
      title: `${caseNumber} — ${action.toUpperCase()} (${source})`,
      description:
        `Target: ${targetDiscordId ? `<@${targetDiscordId}>` : targetCitizenId || 'Unknown'}\n` +
        `Staff: ${staffDiscordId ? `<@${staffDiscordId}>` : staffName || 'System'}\n` +
        `Internal Reason: ${reason}\n` +
        `Public Reason: ${publicReason || reason}` +
        (ticketNumber ? `\nTicket: ${ticketNumber}` : ''),
      colorKey: action === 'ban' ? 'blood_red' : 'gold',
    },
    { actorId: staffDiscordId || staffName, targetId: targetDiscordId || targetCitizenId, action: `mod_${action}` }
  );

  // Wall of Shame
  const [[modRow]] = await ctx.pool.query('SELECT * FROM wh_moderation WHERE id = ?', [res.insertId]);
  if (modRow && ctx.wallOfShame?.postWantedPoster) {
    await ctx.wallOfShame.postWantedPoster(ctx, modRow).catch(() => {});
  }

  // 3 warnings in 30 days -> staff_chat alert
  if (action === 'warn' && (targetDiscordId || targetCitizenId)) {
    const [[{ warnCount }]] = await ctx.pool.query(
      `SELECT COUNT(*) AS warnCount FROM wh_moderation
       WHERE action = 'warn' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
         AND ((? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?))`,
      [targetDiscordId, targetDiscordId, targetCitizenId, targetCitizenId]
    );
    if (warnCount >= 3) {
      const staffChat = await ctx.client.channels.fetch(ctx.config.channels.staff_chat).catch(() => null);
      if (staffChat && staffChat.isTextBased()) {
        await staffChat.send({
          embeds: [warnEmbed(ctx.settings, '3 WARNINGS IN 30 DAYS', `${targetDiscordId ? `<@${targetDiscordId}>` : targetCitizenId} has reached **${warnCount} warnings** in 30 days.`)],
        }).catch(() => {});
      }
    }
  }

  return { id: res.insertId, caseNumber };
}

module.exports = {
  name: 'moderation',
  apply,

  async init(ctx) {
    ctx.moderation = { apply };
  },

  registerRoutes(app, ctx) {
    app.get('/api/moderation/check', async (req, res) => {
      const discordId = req.query.discordId ? String(req.query.discordId) : null;
      const citizenid = req.query.citizenid ? String(req.query.citizenid) : null;

      await ctx.pool.query(
        `UPDATE wh_moderation SET active = 0
         WHERE action = 'ban' AND active = 1 AND expires_at IS NOT NULL AND expires_at <= NOW()`
      );

      const [bans] = await ctx.pool.query(
        `SELECT id, case_number, public_reason, reason, expires_at, created_at FROM wh_moderation
         WHERE action = 'ban' AND active = 1
           AND ((? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?))
         ORDER BY id DESC LIMIT 1`,
        [discordId, discordId, citizenid, citizenid]
      );

      if (bans.length > 0) return res.json({ ok: true, banned: true, ban: bans[0] });
      return res.json({ ok: true, banned: false });
    });

    app.post('/api/moderation/action', async (req, res) => {
      const { action, targetDiscordId, targetCitizenId, staffDiscordId, staffName, reason, publicReason, durationMinutes } = req.body || {};
      if (!['warn', 'kick', 'ban'].includes(action) || !reason) {
        return res.status(400).json({ ok: false, error: 'Invalid action or missing reason' });
      }
      const out = await apply(ctx, {
        action,
        targetDiscordId: targetDiscordId || null,
        targetCitizenId: targetCitizenId || null,
        staffDiscordId: staffDiscordId || null,
        staffName: staffName || null,
        reason: String(reason),
        publicReason: publicReason ? String(publicReason) : null,
        durationMinutes: durationMinutes ? Number(durationMinutes) : null,
        source: 'game',
      });
      res.json({ ok: true, ...out });
    });

    // Receive txAdmin moderation events forwarded by wh-bridge
    app.post('/api/moderation/txadmin', async (req, res) => {
      const { eventType, targetDiscordId, targetCitizenId, staffName, reason, durationMinutes } = req.body || {};
      if (eventType === 'revoked') {
        const [rows] = await ctx.pool.query(
          `SELECT * FROM wh_moderation WHERE action = 'ban' AND active = 1 AND target_discord_id = ?`,
          [targetDiscordId || '']
        );
        await ctx.pool.query(
          `UPDATE wh_moderation SET active = 0, unbanned_by = ?, unbanned_at = NOW(), unban_reason = 'Revoked in txAdmin'
           WHERE action = 'ban' AND active = 1 AND target_discord_id = ?`,
          [staffName || 'txAdmin', targetDiscordId || '']
        );
        for (const r of rows) {
          if (ctx.wallOfShame?.pardonPoster) await ctx.wallOfShame.pardonPoster(ctx, r).catch(() => {});
        }
        return res.json({ ok: true });
      }

      const map = { banned: 'ban', warned: 'warn', kicked: 'kick' };
      const action = map[eventType];
      if (!action) return res.status(400).json({ ok: false, error: 'Unknown txAdmin eventType' });

      const out = await apply(ctx, {
        action,
        targetDiscordId: targetDiscordId || null,
        targetCitizenId: targetCitizenId || null,
        staffName: staffName || 'txAdmin',
        reason: reason || `Issued via txAdmin (${action})`,
        durationMinutes: durationMinutes ? Number(durationMinutes) : null,
        source: 'txadmin',
      });
      res.json({ ok: true, ...out });
    });

    app.get('/api/moderation/pending-actions', async (_req, res) => {
      const [rows] = await ctx.pool.query(
        `SELECT id, action, target_discord_id, target_citizenid, reason, expires_at
         FROM wh_moderation WHERE pushed_ingame = 0 AND action IN ('kick', 'ban')
         ORDER BY id ASC LIMIT 25`
      );
      if (rows.length > 0) {
        await ctx.pool.query(`UPDATE wh_moderation SET pushed_ingame = 1 WHERE id IN (?)`, [rows.map((r) => r.id)]);
      }
      res.json({ ok: true, actions: rows });
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('warn')
        .setDescription('Moderator+: warn a player')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
        .addStringOption((o) => o.setName('public_reason').setDescription('Public-safe reason for Wall of Shame'))
        .addBooleanOption((o) => o.setName('private').setDescription('Hide from Wall of Shame')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Moderator+ required.')], flags: MessageFlags.Ephemeral });
        }
        const raw = interaction.options.getString('target', true).trim();
        const reason = interaction.options.getString('reason', true).trim();
        const publicReason = interaction.options.getString('public_reason')?.trim() || reason;
        const isPrivate = interaction.options.getBoolean('private') || false;
        const did = extractDiscordId(raw);
        const out = await apply(ctx, { action: 'warn', targetDiscordId: did, targetCitizenId: did ? null : raw, staffDiscordId: interaction.user.id, staffName: interaction.user.tag, reason, publicReason, isPrivate });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, `${out.caseNumber} ISSUED`, `Warned \`${raw}\`: ${reason}`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Moderator+: kick a player')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
        .addBooleanOption((o) => o.setName('private').setDescription('Hide from Wall of Shame')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Moderator+ required.')], flags: MessageFlags.Ephemeral });
        }
        const raw = interaction.options.getString('target', true).trim();
        const reason = interaction.options.getString('reason', true).trim();
        const isPrivate = interaction.options.getBoolean('private') || false;
        const did = extractDiscordId(raw);
        const out = await apply(ctx, { action: 'kick', targetDiscordId: did, targetCitizenId: did ? null : raw, staffDiscordId: interaction.user.id, staffName: interaction.user.tag, reason, isPrivate });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, `${out.caseNumber} QUEUED`, `Kick issued for \`${raw}\`.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Admin+: ban a player')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        .addStringOption((o) => o.setName('duration').setDescription('e.g. 24h, 7d, perm').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Internal reason').setRequired(true))
        .addStringOption((o) => o.setName('public_reason').setDescription('Public reason for Wall of Shame'))
        .addBooleanOption((o) => o.setName('discord_ban').setDescription('Also ban from Discord server'))
        .addBooleanOption((o) => o.setName('private').setDescription('Hide from Wall of Shame')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const raw = interaction.options.getString('target', true).trim();
        const durStr = interaction.options.getString('duration', true).trim();
        const reason = interaction.options.getString('reason', true).trim();
        const publicReason = interaction.options.getString('public_reason')?.trim() || reason;
        const discordBan = interaction.options.getBoolean('discord_ban') || false;
        const isPrivate = interaction.options.getBoolean('private') || false;
        const durationMinutes = parseDurationMinutes(durStr);
        if (Number.isNaN(durationMinutes)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'INVALID DURATION', 'Use `30m`, `24h`, `7d`, or `perm`.')], flags: MessageFlags.Ephemeral });
        }
        const did = extractDiscordId(raw);
        const out = await apply(ctx, { action: 'ban', targetDiscordId: did, targetCitizenId: did ? null : raw, staffDiscordId: interaction.user.id, staffName: interaction.user.tag, reason, publicReason, durationMinutes, discordBan, isPrivate });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, `${out.caseNumber} ISSUED`, `Banned \`${raw}\` (${durStr}).`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('unban')
        .setDescription('Admin+: revoke an active ban and pardon Wall of Shame')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const raw = interaction.options.getString('target', true).trim();
        const reason = interaction.options.getString('reason', true).trim();
        const did = extractDiscordId(raw);
        const [activeBans] = await ctx.pool.query(
          `SELECT * FROM wh_moderation WHERE action = 'ban' AND active = 1 AND ((? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?))`,
          [did, did, raw, raw]
        );
        const [res] = await ctx.pool.query(
          `UPDATE wh_moderation SET active = 0, unbanned_by = ?, unbanned_at = NOW(), unban_reason = ?
           WHERE action = 'ban' AND active = 1 AND ((? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?))`,
          [interaction.user.id, reason, did, did, raw, raw]
        );
        for (const b of activeBans) {
          if (ctx.wallOfShame?.pardonPoster) await ctx.wallOfShame.pardonPoster(ctx, b).catch(() => {});
        }
        await ctx.logger.log('moderation', { title: 'UNBAN ISSUED', description: `Target: \`${raw}\`\nStaff: <@${interaction.user.id}>\nReason: ${reason}`, colorKey: 'sage' }, { actorId: interaction.user.id, targetId: did || raw, action: 'mod_unban' });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'PARDONED', `Cleared ${res.affectedRows} active ban(s) for \`${raw}\`.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('timeout')
        .setDescription('Moderator+: timeout a member in Discord')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addIntegerOption((o) => o.setName('minutes').setDescription('Minutes (1-10080)').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Moderator+ required.')], flags: MessageFlags.Ephemeral });
        }
        const member = interaction.options.getMember('user');
        const mins = Math.min(Math.max(interaction.options.getInteger('minutes', true), 1), 10080);
        const reason = interaction.options.getString('reason', true).trim();
        if (!member) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Member not found.')], flags: MessageFlags.Ephemeral });
        await member.timeout(mins * 60_000, reason);
        await ctx.logger.log('moderation', { title: 'DISCORD TIMEOUT', description: `<@${member.id}> timed out for **${mins}m** by <@${interaction.user.id}>.\nReason: ${reason}`, colorKey: 'gold' }, { actorId: interaction.user.id, targetId: member.id, action: 'mod_timeout' });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'TIMED OUT', `Timed out <@${member.id}> for ${mins} minutes.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('history')
        .setDescription('Moderator+: view moderation history')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Moderator+ required.')], flags: MessageFlags.Ephemeral });
        }
        const raw = interaction.options.getString('target', true).trim();
        const did = extractDiscordId(raw);
        const [rows] = await ctx.pool.query(
          `SELECT case_number, id, action, reason, active, created_at FROM wh_moderation
           WHERE (? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?)
           ORDER BY id DESC LIMIT 15`,
          [did, did, raw, raw]
        );
        if (rows.length === 0) return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'MODERATION HISTORY', `No records for \`${raw}\`.`)], flags: MessageFlags.Ephemeral });
        const lines = rows.map((r) => `**${r.case_number || `#${r.id}`} [${r.action.toUpperCase()}]**${r.active ? ' (ACTIVE)' : ''} — ${r.reason}`);
        return interaction.reply({ embeds: [createEmbed(ctx.settings, { title: `MODERATION HISTORY — ${raw}`, description: lines.join('\n'), colorKey: 'parchment' })], flags: MessageFlags.Ephemeral });
      },
    },
  ],
};
