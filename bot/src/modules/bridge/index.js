/**
 * ============================================================================
 * Stage 7 — Game Bridge, Duty Tracking & Character Lookup Module
 * ============================================================================
 * - POST /api/bridge/duty (staff duty sessions + weekly hours report)
 * - POST /api/bridge/heartbeat (player link + playtime tracking)
 * - /player <user or citizenid> (staff)
 * - /mycharacters (player, ephemeral)
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed } = require('../../utils/embeds');
const { t } = require('../../utils/i18n');

// Live in-memory duty rosters for Lawman & Doctor
const activeJobDuty = {
  lawman: new Map(), // discordId -> name
  doctor: new Map(), // discordId -> name
};
const rosterMsgIds = { lawman: null, doctor: null };

async function updateRosterChannel(ctx, roleKey) {
  const channelKey = roleKey === 'lawman' ? 'law_roster' : 'doc_roster';
  const ch = await ctx.client.channels.fetch(ctx.config.channels[channelKey]).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const map = activeJobDuty[roleKey];
  const lines = Array.from(map.entries())
    .map(([id, info]) => `• <@${id}> (**${info.name}**${info.grade ? ` — ${info.grade}` : ''})`)
    .join('\n') || 'No one currently on duty.';
  const embed = createEmbed(ctx.settings, {
    title: roleKey === 'lawman' ? '⭐ ON-DUTY LAWMEN' : '🩺 ON-DUTY DOCTORS',
    description: lines,
    colorKey: roleKey === 'lawman' ? 'gold' : 'parchment',
  });

  if (!rosterMsgIds[roleKey]) {
    const msgs = await ch.messages.fetch({ limit: 10 }).catch(() => null);
    const existing = msgs?.find((m) => m.author.id === ctx.client.user.id);
    if (existing) rosterMsgIds[roleKey] = existing.id;
  }
  if (rosterMsgIds[roleKey]) {
    const msg = await ch.messages.fetch(rosterMsgIds[roleKey]).catch(() => null);
    if (msg) {
      await msg.edit({ embeds: [embed] }).catch(() => {});
      return;
    }
  }
  const sent = await ch.send({ embeds: [embed] }).catch(() => null);
  if (sent) rosterMsgIds[roleKey] = sent.id;
}

function extractDiscordId(input) {
  if (!input) return null;
  const m = String(input).trim().match(/^(?:<@!?)?(\d{17,20})>?$/);
  return m ? m[1] : null;
}

async function fetchRsgCharacters(pool, { citizenid, license }) {
  try {
    if (citizenid) {
      const [rows] = await pool.query(
        `SELECT citizenid, charinfo, job, money, last_updated FROM players WHERE citizenid = ? LIMIT 10`,
        [citizenid]
      );
      return rows;
    }
    if (license) {
      const [rows] = await pool.query(
        `SELECT citizenid, charinfo, job, money, last_updated FROM players WHERE license = ? LIMIT 10`,
        [license]
      );
      return rows;
    }
  } catch {
    // RSG `players` table may not exist in a standalone bot-only dev DB
  }
  return [];
}

function formatCharLine(row) {
  let name = row.citizenid;
  let jobName = 'unemployed';
  try {
    const ci = typeof row.charinfo === 'string' ? JSON.parse(row.charinfo) : row.charinfo;
    if (ci?.firstname || ci?.lastname) name = `${ci.firstname || ''} ${ci.lastname || ''}`.trim();
  } catch {
    // ignore
  }
  try {
    const j = typeof row.job === 'string' ? JSON.parse(row.job) : row.job;
    if (j?.label || j?.name) jobName = j.label || j.name;
  } catch {
    // ignore
  }
  return `• **${name}** (\`${row.citizenid}\`) — Job: **${jobName}**`;
}

module.exports = {
  name: 'bridge',

  async init(ctx) {
    // Weekly staff duty hours report (Mondays 09:05 UTC)
    cron.schedule('5 9 * * 1', async () => {
      if (!ctx.client.isReady()) return;
      try {
        const [rows] = await ctx.pool.query(
          `SELECT discord_id, SUM(COALESCE(duration_seconds, 0)) AS total_sec, COUNT(*) AS sessions
           FROM wh_duty_sessions
           WHERE started_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
           GROUP BY discord_id
           ORDER BY total_sec DESC`
        );
        const lines =
          rows.map((r) => `• <@${r.discord_id}>: **${(r.total_sec / 3600).toFixed(2)}h** (${r.sessions} sessions)`).join('\n') ||
          'No duty sessions logged this week.';
        const staffChat = await ctx.client.channels.fetch(ctx.config.channels.staff_chat).catch(() => null);
        if (staffChat && staffChat.isTextBased()) {
          await staffChat.send({
            embeds: [createEmbed(ctx.settings, { title: 'Weekly Staff Duty Hours', description: lines, colorKey: 'gold' })],
          });
        }
      } catch (err) {
        console.error('[Bridge Duty Cron] Error:', err.message);
      }
    });
  },

  registerRoutes(app, ctx) {
    app.post('/api/bridge/duty', async (req, res) => {
      const { discordId, staffName, onDuty } = req.body || {};
      if (!discordId) return res.status(400).json({ ok: false, error: 'Missing discordId' });

      if (onDuty) {
        await ctx.pool.query(
          `INSERT INTO wh_duty_sessions (discord_id, staff_name) VALUES (?, ?)`,
          [String(discordId), staffName ? String(staffName).slice(0, 64) : null]
        );
      } else {
        await ctx.pool.query(
          `UPDATE wh_duty_sessions
           SET ended_at = NOW(), duration_seconds = TIMESTAMPDIFF(SECOND, started_at, NOW())
           WHERE discord_id = ? AND ended_at IS NULL
           ORDER BY id DESC LIMIT 1`,
          [String(discordId)]
        );
      }

      await ctx.logger.log(
        'admin',
        {
          title: `Staff Duty ${onDuty ? 'Started' : 'Ended'}`,
          description: `<@${discordId}> (${staffName || 'Staff'}) went **${onDuty ? 'ON DUTY' : 'OFF DUTY'}** in-game.`,
          colorKey: onDuty ? 'success' : 'info',
        },
        { actorId: String(discordId), action: onDuty ? 'duty_on' : 'duty_off' }
      );

      res.json({ ok: true });
    });

    app.get('/api/bridge/welcome-text', async (req, res) => {
      const discordId = req.query.discordId ? String(req.query.discordId) : null;
      if (!discordId) return res.json({ ok: true, message: t('en', 'ingame.welcome') });
      const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
      const member = guild ? await guild.members.fetch(discordId).catch(() => null) : null;
      res.json({ ok: true, message: t(member || 'en', 'ingame.welcome') });
    });

    app.post('/api/bridge/heartbeat', async (req, res) => {
      const { discordId, citizenid, license, addMinutes = 0 } = req.body || {};
      if (!discordId) return res.status(400).json({ ok: false, error: 'Missing discordId' });

      // Alt detection: same license on a different Discord account
      if (license) {
        const [alts] = await ctx.pool.query(
          `SELECT discord_id FROM wh_player_links WHERE license = ? AND discord_id != ?`,
          [String(license), String(discordId)]
        );
        if (alts.length > 0) {
          const otherIds = alts.map((a) => `<@${a.discord_id}>`).join(', ');
          await ctx.logger.log(
            'safety',
            {
              title: 'ALT ACCOUNT DETECTED',
              description: `<@${discordId}> connected with RedM license \`${license}\` previously linked to ${otherIds}.`,
              colorKey: 'blood_red',
            },
            { actorId: String(discordId), action: 'alt_detected' }
          );
        }
      }

      await ctx.pool.query(
        `INSERT INTO wh_player_links (discord_id, citizenid, license, playtime_minutes)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           citizenid = COALESCE(VALUES(citizenid), citizenid),
           license = COALESCE(VALUES(license), license),
           playtime_minutes = playtime_minutes + VALUES(playtime_minutes),
           last_seen = NOW()`,
        [String(discordId), citizenid || null, license || null, Number(addMinutes) || 0]
      );

      res.json({ ok: true });
    });

    // Live Lawman / Doctor duty roster
    app.post('/api/bridge/job-duty', async (req, res) => {
      const { discordId, name, jobName, jobGrade, onDuty } = req.body || {};
      if (!discordId) return res.status(400).json({ ok: false, error: 'Missing discordId' });
      const roleKey = ctx.settings.perms?.jobRoles?.[String(jobName || '').toLowerCase()] || null;
      if (onDuty && roleKey && activeJobDuty[roleKey]) {
        activeJobDuty[roleKey].set(String(discordId), { name: name || 'Deputy', grade: jobGrade || null });
        await updateRosterChannel(ctx, roleKey);
      } else {
        for (const rk of ['lawman', 'doctor']) {
          if (activeJobDuty[rk].delete(String(discordId))) {
            await updateRosterChannel(ctx, rk);
          }
        }
      }
      res.json({ ok: true });
    });

    // Pending compensations delivered on PlayerLoaded
    app.get('/api/bridge/pending-compensations/:discordId', async (req, res) => {
      const discordId = String(req.params.discordId);
      const [rows] = await ctx.pool.query(
        `SELECT id, grant_type, item_or_account, amount, reason FROM wh_compensations
         WHERE discord_id = ? AND claimed = 0 ORDER BY id ASC`,
        [discordId]
      );
      if (rows.length > 0) {
        await ctx.pool.query(
          `UPDATE wh_compensations SET claimed = 1, claimed_at = NOW() WHERE id IN (?)`,
          [rows.map((r) => r.id)]
        );
      }
      res.json({ ok: true, compensations: rows });
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('player')
        .setDescription('Staff: inspect a player profile, characters, playtime, and moderation history')
        .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Staff only.')], flags: MessageFlags.Ephemeral });
        }

        const raw = interaction.options.getString('target', true).trim();
        const did = extractDiscordId(raw);

        const [links] = await ctx.pool.query(
          `SELECT * FROM wh_player_links WHERE discord_id = ? OR citizenid = ? LIMIT 1`,
          [did || '', raw]
        );
        const link = links[0];
        const targetDiscordId = link?.discord_id || did;
        const targetCitizenId = link?.citizenid || (did ? null : raw);

        const chars = await fetchRsgCharacters(ctx.pool, {
          citizenid: targetCitizenId,
          license: link?.license,
        });

        const [[modStats]] = await ctx.pool.query(
          `SELECT
             SUM(CASE WHEN action = 'warn' THEN 1 ELSE 0 END) AS warns,
             SUM(CASE WHEN action = 'ban' AND active = 1 THEN 1 ELSE 0 END) AS active_bans
           FROM wh_moderation
           WHERE (? IS NOT NULL AND target_discord_id = ?) OR (? IS NOT NULL AND target_citizenid = ?)`,
          [targetDiscordId, targetDiscordId, targetCitizenId, targetCitizenId]
        );

        let notesText = 'None';
        if (targetDiscordId) {
          const [notes] = await ctx.pool.query(
            `SELECT note, staff_discord_id, created_at FROM wh_staff_notes WHERE target_discord_id = ? ORDER BY id DESC LIMIT 5`,
            [targetDiscordId]
          );
          if (notes.length > 0) {
            notesText = notes.map((n) => `• ${n.note} (<@${n.staff_discord_id}>)`).join('\n');
          }
        }

        const charText = chars.length > 0 ? chars.map(formatCharLine).join('\n') : 'No RSG character records found.';
        const lastSeen = link?.last_seen ? `<t:${Math.floor(new Date(link.last_seen).getTime() / 1000)}:R>` : 'Unknown';
        const playtime = link ? `${Math.floor((link.playtime_minutes || 0) / 60)}h ${(link.playtime_minutes || 0) % 60}m` : '0m';

        return interaction.reply({
          embeds: [
            createEmbed(ctx.settings, {
              title: `Player Lookup — ${raw}`,
              colorKey: 'parchment',
              fields: [
                { name: 'Discord', value: targetDiscordId ? `<@${targetDiscordId}>` : 'Unlinked', inline: true },
                { name: 'Last Seen', value: lastSeen, inline: true },
                { name: 'Playtime', value: playtime, inline: true },
                { name: 'Warnings / Active Bans', value: `${modStats?.warns || 0} / ${modStats?.active_bans || 0}`, inline: true },
                { name: 'Characters', value: charText.slice(0, 1024), inline: false },
                { name: 'Staff Notes', value: notesText.slice(0, 1024), inline: false },
              ],
            }),
          ],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('mycharacters')
        .setDescription('View your linked West Haven characters'),
      async execute(interaction, ctx) {
        const [links] = await ctx.pool.query(`SELECT * FROM wh_player_links WHERE discord_id = ? LIMIT 1`, [interaction.user.id]);
        const link = links[0];
        if (!link) {
          return interaction.reply({
            embeds: [infoEmbed(ctx.settings, 'Your Characters', 'No in-game character link found yet. Join the server to link automatically.')],
            flags: MessageFlags.Ephemeral,
          });
        }
        const chars = await fetchRsgCharacters(ctx.pool, { citizenid: link.citizenid, license: link.license });
        const charText = chars.length > 0 ? chars.map(formatCharLine).join('\n') : `Citizen ID: \`${link.citizenid || 'Pending'}\``;
        return interaction.reply({
          embeds: [
            createEmbed(ctx.settings, {
              title: 'Your West Haven Characters',
              description: `${charText}\n\nPlaytime: **${Math.floor((link.playtime_minutes || 0) / 60)}h ${(link.playtime_minutes || 0) % 60}m**`,
              colorKey: 'gold',
            }),
          ],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('compensate')
        .setDescription('Admin+: queue an in-game cash, bank, or item compensation for next login')
        .addUserOption((o) => o.setName('user').setDescription('Target player').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('type')
            .setDescription('Grant type')
            .setRequired(true)
            .addChoices({ name: 'Cash', value: 'cash' }, { name: 'Bank', value: 'bank' }, { name: 'Item', value: 'item' })
        )
        .addStringOption((o) => o.setName('item_or_account').setDescription('Item name (e.g. bread) or cash/bank').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Amount').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason / ticket #').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const user = interaction.options.getUser('user', true);
        const grantType = interaction.options.getString('type', true);
        const itemOrAcc = interaction.options.getString('item_or_account', true).trim();
        const amount = Math.max(interaction.options.getInteger('amount', true), 1);
        const reason = interaction.options.getString('reason', true).trim();

        const [res] = await ctx.pool.query(
          `INSERT INTO wh_compensations (discord_id, grant_type, item_or_account, amount, reason, issued_by)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [user.id, grantType, itemOrAcc, amount, reason, interaction.user.id]
        );
        await ctx.logger.log(
          'admin',
          {
            title: `COMPENSATION QUEUED (#${res.insertId})`,
            description: `Target: <@${user.id}>\nGrant: **${amount}x ${itemOrAcc}** (${grantType})\nReason: ${reason}\nAdmin: <@${interaction.user.id}>`,
            colorKey: 'gold',
          },
          { actorId: interaction.user.id, targetId: user.id, action: 'compensate' }
        );
        return interaction.reply({
          embeds: [successEmbed(ctx.settings, 'COMPENSATION QUEUED', `Queued **${amount}x ${itemOrAcc}** (${grantType}) for <@${user.id}> on next login.`)],
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
};
