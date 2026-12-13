/**
 * ============================================================================
 * Stage 10 — Staff Tools Module
 * ============================================================================
 * - /staff-apply (Settlers with min playtime -> staff_applications)
 * - /loa start (On Leave role + auto-remove on return date)
 * - /staffnote add | list (player staff notes)
 * - /staff promote | demote (Admin+)
 * - Weekly staff activity report + 14-day inactivity flag
 * - Staff Trainee co-sign button support
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');

const STAFF_RANK_KEYS = ['staff_trainee', 'support', 'moderator', 'admin', 'head_admin', 'owner'];

async function requestCosign(ctx, { traineeId, actionType, payload, summary }) {
  const [res] = await ctx.pool.query(
    `INSERT INTO wh_cosign_requests (trainee_id, action_type, payload) VALUES (?, ?, ?)`,
    [traineeId, actionType, JSON.stringify(payload)]
  );
  const cosignId = res.insertId;
  const ch = await ctx.client.channels.fetch(ctx.config.channels.staff_commands).catch(() => null);
  if (ch && ch.isTextBased()) {
    const msg = await ch.send({
      content: ctx.config.roles.moderator ? `<@&${ctx.config.roles.moderator}>` : undefined,
      embeds: [
        warnEmbed(
          ctx.settings,
          `CO-SIGN REQUIRED (#${cosignId})`,
          `Staff Trainee <@${traineeId}> requested: **${actionType}**\n\n${summary}`
        ),
      ],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`staff:cosign:approve:${cosignId}`).setLabel('Co-Sign (Mod+)').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`staff:cosign:cancel:${cosignId}`).setLabel('Cancel').setStyle(ButtonStyle.Danger)
        ),
      ],
    });
    await ctx.pool.query('UPDATE wh_cosign_requests SET message_id = ? WHERE id = ?', [msg.id, cosignId]);
  }
  return cosignId;
}

module.exports = {
  name: 'staff',
  requestCosign,

  async init(ctx) {
    ctx.staffTools = { requestCosign };
    // Hourly check for expired LOAs
    cron.schedule('0 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      const [expired] = await ctx.pool.query(
        `SELECT * FROM wh_staff_loa WHERE active = 1 AND return_date <= NOW()`
      );
      if (expired.length === 0) return;
      const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
      for (const row of expired) {
        if (guild && ctx.config.roles.on_loa) {
          const m = await guild.members.fetch(row.discord_id).catch(() => null);
          if (m && m.roles.cache.has(ctx.config.roles.on_loa)) {
            await m.roles.remove(ctx.config.roles.on_loa, 'LOA ended').catch(() => {});
          }
        }
        await ctx.pool.query('UPDATE wh_staff_loa SET active = 0 WHERE id = ?', [row.id]);
      }
    });

    // Weekly staff activity report (Mondays 09:15 UTC)
    cron.schedule('15 9 * * 1', async () => {
      if (!ctx.client.isReady()) return;
      const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
      if (!guild) return;
      await guild.members.fetch().catch(() => {});

      const staffMembers = guild.members.cache.filter((m) => !m.user.bot && ctx.perms.isStaff(m));
      const lines = [];
      const inactiveList = [];
      const inactDays = ctx.settings.staffTools?.inactivityFlagDays || 14;

      for (const m of staffMembers.values()) {
        const [[tStats]] = await ctx.pool.query(
          `SELECT COUNT(*) AS cnt FROM wh_tickets WHERE (claimed_by = ? OR closed_by = ?) AND updated_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
          [m.id, m.id]
        );
        const [[aStats]] = await ctx.pool.query(
          `SELECT COUNT(*) AS cnt FROM wh_applications WHERE decided_by = ? AND decided_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
          [m.id]
        );
        const [[mStats]] = await ctx.pool.query(
          `SELECT COUNT(*) AS cnt FROM wh_moderation WHERE staff_discord_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
          [m.id]
        );
        const [[dStats]] = await ctx.pool.query(
          `SELECT ROUND(SUM(COALESCE(duration_seconds, 0)) / 3600, 1) AS hrs FROM wh_duty_sessions WHERE discord_id = ? AND started_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
          [m.id]
        );
        const total = (tStats.cnt || 0) + (aStats.cnt || 0) + (mStats.cnt || 0);
        lines.push(`• <@${m.id}>: Tickets **${tStats.cnt}**, Apps **${aStats.cnt}**, Mod **${mStats.cnt}**, Duty **${dStats.hrs || 0}h**`);

        if (total === 0 && !ctx.perms.hasRole(m, 'on_loa')) {
          const [[recent]] = await ctx.pool.query(
            `SELECT COUNT(*) AS cnt FROM wh_logs WHERE actor_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
            [m.id, inactDays]
          );
          if ((recent.cnt || 0) === 0) inactiveList.push(`<@${m.id}>`);
        }
      }

      const staffChat = await ctx.client.channels.fetch(ctx.config.channels.staff_chat).catch(() => null);
      if (staffChat && staffChat.isTextBased()) {
        await staffChat.send({
          embeds: [
            createEmbed(ctx.settings, {
              title: 'WEEKLY STAFF ACTIVITY REPORT',
              description: lines.join('\n').slice(0, 3800) || 'No staff found.',
              colorKey: 'gold',
              fields: inactiveList.length > 0 ? [{ name: `Inactive (${inactDays}d+)`, value: inactiveList.join(', ') }] : [],
            }),
          ],
        }).catch(() => {});
      }
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder().setName('staff-apply').setDescription('Settlers: apply to join the West Haven Staff team'),
      async execute(interaction, ctx) {
        if (!ctx.perms.isPlayer(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT ELIGIBLE', 'Only Settlers can apply for staff.')], flags: MessageFlags.Ephemeral });
        }
        const minMins = ctx.settings.staffTools?.minPlaytimeMinutesForStaffApply || 600;
        const [[link]] = await ctx.pool.query('SELECT playtime_minutes FROM wh_player_links WHERE discord_id = ?', [interaction.user.id]);
        if ((link?.playtime_minutes || 0) < minMins) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'PLAYTIME REQUIRED', `You need at least ${Math.round(minMins / 60)} hours of playtime to apply for staff.`)], flags: MessageFlags.Ephemeral });
        }

        const modal = new ModalBuilder()
          .setCustomId('staff:apply_modal')
          .setTitle('Staff Application')
          .addComponents(
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('why').setLabel('Why do you want to join West Haven Staff?').setStyle(TextInputStyle.Paragraph).setRequired(true)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('exp').setLabel('Previous moderation / staff experience').setStyle(TextInputStyle.Paragraph).setRequired(true)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('hours').setLabel('Weekly availability (IST)').setStyle(TextInputStyle.Short).setRequired(true))
          );
        return interaction.showModal(modal);
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('loa')
        .setDescription('Staff: manage Leave of Absence')
        .addSubcommand((s) =>
          s
            .setName('start')
            .setDescription('Start a Leave of Absence')
            .addStringOption((o) => o.setName('until').setDescription('Return date YYYY-MM-DD').setRequired(true))
            .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const until = interaction.options.getString('until', true).trim();
        const reason = interaction.options.getString('reason', true).trim();
        const retDate = new Date(`${until}T23:59:00+05:30`);
        if (Number.isNaN(retDate.getTime())) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'INVALID DATE', 'Use `YYYY-MM-DD`.')], flags: MessageFlags.Ephemeral });

        if (ctx.config.roles.on_loa) await interaction.member.roles.add(ctx.config.roles.on_loa, 'LOA started').catch(() => {});
        const loaCh = await ctx.client.channels.fetch(ctx.config.channels.loa_requests).catch(() => null);
        let msgId = null;
        if (loaCh && loaCh.isTextBased()) {
          const msg = await loaCh.send({
            embeds: [infoEmbed(ctx.settings, 'LEAVE OF ABSENCE', `Staff: <@${interaction.user.id}>\nReturn Date: **${until}**\nReason: ${reason}`)],
          });
          msgId = msg.id;
        }
        await ctx.pool.query(
          `INSERT INTO wh_staff_loa (discord_id, reason, return_date, message_id) VALUES (?, ?, ?, ?)`,
          [interaction.user.id, reason, retDate, msgId]
        );
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'LOA RECORDED', `On Leave until **${until}**.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('staffnote')
        .setDescription('Staff: manage internal staff notes on players')
        .addSubcommand((s) =>
          s
            .setName('add')
            .setDescription('Add a note on a player')
            .addUserOption((o) => o.setName('user').setDescription('Target player').setRequired(true))
            .addStringOption((o) => o.setName('text').setDescription('Note').setRequired(true))
        )
        .addSubcommand((s) =>
          s
            .setName('list')
            .setDescription('List notes for a player')
            .addUserOption((o) => o.setName('user').setDescription('Target player').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const sub = interaction.options.getSubcommand();
        const user = interaction.options.getUser('user', true);
        if (sub === 'add') {
          const text = interaction.options.getString('text', true).trim();
          await ctx.pool.query(`INSERT INTO wh_staff_notes (target_discord_id, staff_discord_id, note) VALUES (?, ?, ?)`, [user.id, interaction.user.id, text]);
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'NOTE ADDED', `Saved note for <@${user.id}>.`)], flags: MessageFlags.Ephemeral });
        }
        const [rows] = await ctx.pool.query(`SELECT note, staff_discord_id, created_at FROM wh_staff_notes WHERE target_discord_id = ? ORDER BY id DESC LIMIT 15`, [user.id]);
        const desc = rows.map((r) => `• ${r.note} — <@${r.staff_discord_id}> (<t:${Math.floor(new Date(r.created_at).getTime() / 1000)}:R>)`).join('\n') || 'No notes.';
        return interaction.reply({ embeds: [createEmbed(ctx.settings, { title: `STAFF NOTES — ${user.username}`, description: desc, colorKey: 'parchment' })], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('staff')
        .setDescription('Admin+: promote or demote staff members')
        .addSubcommand((s) =>
          s
            .setName('promote')
            .setDescription('Set a staff member role')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
            .addStringOption((o) =>
              o
                .setName('role')
                .setDescription('New rank')
                .setRequired(true)
                .addChoices(
                  { name: 'Staff Trainee', value: 'staff_trainee' },
                  { name: 'Support', value: 'support' },
                  { name: 'Moderator', value: 'moderator' },
                  { name: 'Admin', value: 'admin' },
                  { name: 'Head Admin', value: 'head_admin' }
                )
            )
        )
        .addSubcommand((s) =>
          s
            .setName('demote')
            .setDescription('Demote or remove staff rank')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
            .addStringOption((o) =>
              o
                .setName('role')
                .setDescription('Target rank (or none)')
                .setRequired(true)
                .addChoices(
                  { name: 'None (Remove Staff)', value: 'none' },
                  { name: 'Staff Trainee', value: 'staff_trainee' },
                  { name: 'Support', value: 'support' },
                  { name: 'Moderator', value: 'moderator' }
                )
            )
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        const sub = interaction.options.getSubcommand();
        const member = interaction.options.getMember('user');
        const newRank = interaction.options.getString('role', true);
        if (!member) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Member not found.')], flags: MessageFlags.Ephemeral });

        for (const rk of STAFF_RANK_KEYS) {
          const rid = ctx.config.roles[rk];
          if (rid && rk !== 'owner' && member.roles.cache.has(rid)) {
            await member.roles.remove(rid, `Staff ${sub} by ${interaction.user.tag}`).catch(() => {});
          }
        }
        if (newRank !== 'none' && ctx.config.roles[newRank]) {
          await member.roles.add(ctx.config.roles[newRank], `Staff ${sub} by ${interaction.user.tag}`).catch(() => {});
        }

        const annCh = await ctx.client.channels.fetch(ctx.config.channels.staff_announcements).catch(() => null);
        if (annCh && annCh.isTextBased()) {
          await annCh.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: sub === 'promote' ? 'STAFF PROMOTION' : 'STAFF CHANGE',
                description: `<@${member.id}> has been ${sub === 'promote' ? 'promoted' : 'updated'} to **${newRank.replace('_', ' ').toUpperCase()}** by <@${interaction.user.id}>.`,
                colorKey: sub === 'promote' ? 'gold' : 'dust',
              }),
            ],
          }).catch(() => {});
        }
        await ctx.logger.log('admin', { title: `STAFF ${sub.toUpperCase()}`, description: `<@${member.id}> -> ${newRank} by <@${interaction.user.id}>`, colorKey: 'gold' }, { actorId: interaction.user.id, targetId: member.id, action: `staff_${sub}` });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'UPDATED', `Updated <@${member.id}> to **${newRank}**.`)], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  modals: [
    {
      customId: 'staff:apply_modal',
      async execute(interaction, ctx) {
        const answers = {
          why: interaction.fields.getTextInputValue('why').trim(),
          exp: interaction.fields.getTextInputValue('exp').trim(),
          hours: interaction.fields.getTextInputValue('hours').trim(),
        };
        const [res] = await ctx.pool.query(
          `INSERT INTO wh_staff_applications (discord_id, answers) VALUES (?, ?)`,
          [interaction.user.id, JSON.stringify(answers)]
        );
        const ch = await ctx.client.channels.fetch(ctx.config.channels.staff_applications).catch(() => null);
        if (ch && ch.isTextBased()) {
          const msg = await ch.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: `STAFF APPLICATION #${res.insertId}`,
                description: `Applicant: <@${interaction.user.id}>`,
                colorKey: 'gold',
                fields: [
                  { name: 'Why Staff?', value: answers.why },
                  { name: 'Experience', value: answers.exp },
                  { name: 'Availability (IST)', value: answers.hours },
                ],
              }),
            ],
            components: [
              new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`staff:app_approve:${res.insertId}`).setLabel('Approve (Trainee)').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`staff:app_deny:${res.insertId}`).setLabel('Deny').setStyle(ButtonStyle.Danger)
              ),
            ],
          });
          await ctx.pool.query('UPDATE wh_staff_applications SET message_id = ? WHERE id = ?', [msg.id, res.insertId]);
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'SUBMITTED', 'Your staff application has been sent to the Judges.')], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  buttons: [
    {
      prefix: 'staff:app_approve:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        const id = Number(interaction.customId.split(':')[2]);
        const [[row]] = await ctx.pool.query('SELECT * FROM wh_staff_applications WHERE id = ?', [id]);
        if (!row || row.status !== 'pending') return;
        const member = await interaction.guild.members.fetch(row.discord_id).catch(() => null);
        if (member && ctx.config.roles.staff_trainee) await member.roles.add(ctx.config.roles.staff_trainee).catch(() => {});
        if (member) await member.send({ embeds: [successEmbed(ctx.settings, 'STAFF APPLICATION APPROVED', 'Welcome to the Marshals! You have been granted **Staff Trainee**.')] }).catch(() => {});
        await ctx.pool.query(`UPDATE wh_staff_applications SET status = 'approved', decided_by = ? WHERE id = ?`, [interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },
    {
      prefix: 'staff:app_deny:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        const id = Number(interaction.customId.split(':')[2]);
        const [[row]] = await ctx.pool.query('SELECT * FROM wh_staff_applications WHERE id = ?', [id]);
        if (!row || row.status !== 'pending') return;
        const member = await interaction.guild.members.fetch(row.discord_id).catch(() => null);
        if (member) await member.send({ embeds: [errorEmbed(ctx.settings, 'STAFF APPLICATION DENIED', 'Thank you for applying, but we are unable to bring you onto the team right now.')] }).catch(() => {});
        await ctx.pool.query(`UPDATE wh_staff_applications SET status = 'denied', decided_by = ? WHERE id = ?`, [interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },
    {
      prefix: 'staff:cosign:approve:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Moderator+ required to co-sign.')], flags: MessageFlags.Ephemeral });
        }
        const id = Number(interaction.customId.split(':')[3]);
        const [[reqRow]] = await ctx.pool.query('SELECT * FROM wh_cosign_requests WHERE id = ?', [id]);
        if (!reqRow || reqRow.status !== 'pending') return;

        const payload = typeof reqRow.payload === 'string' ? JSON.parse(reqRow.payload) : reqRow.payload;
        await ctx.pool.query(`UPDATE wh_cosign_requests SET status = 'approved', cosigned_by = ?, decided_at = NOW() WHERE id = ?`, [interaction.user.id, id]);

        if (reqRow.action_type === 'app_approve' && payload.discordId) {
          const member = await interaction.guild.members.fetch(payload.discordId).catch(() => null);
          if (member) {
            if (ctx.config.roles.applicant) await member.roles.remove(ctx.config.roles.applicant).catch(() => {});
            if (ctx.config.roles.whitelisted) await member.roles.add(ctx.config.roles.whitelisted).catch(() => {});
          }
          await ctx.pool.query(`UPDATE wh_applications SET status = 'approved', decided_by = ?, decided_at = NOW() WHERE id = ?`, [interaction.user.id, payload.appId]);
        } else if (reqRow.action_type === 'app_deny' && payload.appId) {
          await ctx.pool.query(
            `UPDATE wh_applications SET status = 'denied', public_reason = ?, denial_reason = ?, decided_by = ?, decided_at = NOW(), reapply_after = DATE_ADD(NOW(), INTERVAL 7 DAY) WHERE id = ?`,
            [payload.reason, payload.reason, interaction.user.id, payload.appId]
          );
        }

        return interaction.update({
          embeds: [successEmbed(ctx.settings, `CO-SIGNED (#${id})`, `Approved by <@${interaction.user.id}> for trainee <@${reqRow.trainee_id}>.`)],
          components: [],
        });
      },
    },
    {
      prefix: 'staff:cosign:cancel:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member) && !ctx.perms.hasRole(interaction.member, 'moderator')) return;
        const id = Number(interaction.customId.split(':')[3]);
        await ctx.pool.query(`UPDATE wh_cosign_requests SET status = 'cancelled', cosigned_by = ?, decided_at = NOW() WHERE id = ?`, [interaction.user.id, id]);
        return interaction.update({ embeds: [infoEmbed(ctx.settings, `CO-SIGN CANCELLED (#${id})`, `Cancelled by <@${interaction.user.id}>.`)], components: [] });
      },
    },
  ],
};
