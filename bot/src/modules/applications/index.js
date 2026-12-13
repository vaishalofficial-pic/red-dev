/**
 * ============================================================================
 * Stage 3 — Rules Agreement, 18+ Check & Whitelist Applications (V2)
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { createEmbed, notifyEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed, DIVIDER } = require('../../utils/embeds');
const { nextNumber } = require('../../utils/numbering');
const { t, getUserLang } = require('../../utils/i18n');

const drafts = new Map();

function formatIST(dateVal) {
  if (!dateVal) return 'N/A';
  return new Date(dateVal).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';
}

function buildQuestionsModal(customId, title, questions) {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title);
  for (const q of questions.slice(0, 5)) {
    const input = new TextInputBuilder()
      .setCustomId(q.id)
      .setLabel(q.label.slice(0, 45))
      .setStyle(q.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(q.required !== false);
    if (q.placeholder) input.setPlaceholder(q.placeholder.slice(0, 100));
    if (q.minLength) input.setMinLength(q.minLength);
    if (q.maxLength) input.setMaxLength(q.maxLength);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }
  return modal;
}

function buildStaffButtons(appId, disabledAll = false) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`app:review:${appId}`).setLabel('Start Review').setStyle(ButtonStyle.Primary).setDisabled(disabledAll),
    new ButtonBuilder().setCustomId(`app:approve:${appId}`).setLabel('Approve').setStyle(ButtonStyle.Success).setDisabled(disabledAll),
    new ButtonBuilder().setCustomId(`app:deny:${appId}`).setLabel('Deny').setStyle(ButtonStyle.Danger).setDisabled(disabledAll),
    new ButtonBuilder().setCustomId(`app:interview:${appId}`).setLabel('Interview').setStyle(ButtonStyle.Secondary).setDisabled(disabledAll)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`app:hold:${appId}`).setLabel('On Hold').setStyle(ButtonStyle.Secondary).setDisabled(disabledAll),
    new ButtonBuilder().setCustomId(`app:moreinfo:${appId}`).setLabel('Request More Info').setStyle(ButtonStyle.Secondary).setDisabled(disabledAll)
  );
  return [row1, row2];
}

async function buildTrackerEmbed(ctx, appRow) {
  const [hist] = await ctx.pool.query(
    `SELECT to_status, note, created_at FROM wh_application_history WHERE application_id = ? ORDER BY id ASC`,
    [appRow.id]
  );

  let queuePos = null;
  if (appRow.status === 'pending') {
    const [[{ pos }]] = await ctx.pool.query(
      `SELECT COUNT(*) AS pos FROM wh_applications WHERE status = 'pending' AND id <= ?`,
      [appRow.id]
    );
    queuePos = pos;
  }

  const timeline = hist
    .map((h) => `• **${h.to_status.replace(/_/g, ' ').toUpperCase()}** — ${formatIST(h.created_at)}${h.note ? ` (${h.note})` : ''}`)
    .join('\n') || '• Submitted';

  const nextStepsMap = {
    pending: 'Your application is in the queue. A Marshal will begin reviewing it soon.',
    under_review: 'A Marshal is currently reviewing your application.',
    interview: 'Please select an interview time slot below and be ready in the Interview Room.',
    more_info: 'Please reply directly in this channel with the requested details.',
    on_hold: 'Your application is temporarily on hold while staff check details.',
    approved: 'Entry granted! Read the connect steps and ride into West Haven.',
    denied: `Denied. You may reapply after ${formatIST(appRow.reapply_after)}.`,
    withdrawn: 'Application withdrawn.',
    expired: 'Expired due to 7 days with no response.',
  };

  return createEmbed(ctx.settings, {
    title: `APPLICATION TRACKER — ${appRow.app_number || `#${appRow.id}`}`,
    colorKey: appRow.status === 'approved' ? 'sage' : appRow.status === 'denied' ? 'blood_red' : 'parchment',
    fields: [
      { name: 'Status', value: `\`${appRow.status.replace(/_/g, ' ').toUpperCase()}\``, inline: true },
      { name: 'Reviewer', value: appRow.reviewer_id ? 'A Marshal' : 'Unassigned', inline: true },
      ...(queuePos !== null ? [{ name: 'Queue Position', value: `#${queuePos}`, inline: true }] : []),
      { name: 'Timeline (IST)', value: timeline.slice(0, 1024), inline: false },
      { name: 'Next Steps', value: nextStepsMap[appRow.status] || 'Wait for staff update.', inline: false },
    ],
  });
}

async function updateApplicationStatus(ctx, appRow, { toStatus, changedBy, note = null, extraSql = '', extraParams = [] }) {
  const fromStatus = appRow.status;
  await ctx.pool.query(
    `UPDATE wh_applications SET status = ? ${extraSql ? ', ' + extraSql : ''} WHERE id = ?`,
    [toStatus, ...extraParams, appRow.id]
  );
  await ctx.pool.query(
    `INSERT INTO wh_application_history (application_id, changed_by, from_status, to_status, note) VALUES (?, ?, ?, ?, ?)`,
    [appRow.id, changedBy, fromStatus, toStatus, note]
  );
  appRow.status = toStatus;

  if (appRow.channel_id && appRow.tracker_message_id) {
    const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
    if (ch && ch.isTextBased()) {
      const msg = await ch.messages.fetch(appRow.tracker_message_id).catch(() => null);
      if (msg) {
        await msg.edit({ embeds: [await buildTrackerEmbed(ctx, appRow)] }).catch(() => {});
      }
    }
  }
}

async function checkEligibility(member, ctx) {
  const { perms, pool } = ctx;
  if (!perms.hasRole(member, 'age_verified') || perms.hasRole(member, 'unverified')) {
    return {
      ok: false,
      reason: `You must confirm you are 18+ and click **Sign the Ledger** in <#${ctx.config.channels.rules}> first.`,
    };
  }
  if (perms.hasRole(member, 'whitelisted') || perms.isPlayer(member)) {
    return { ok: false, reason: 'You are already a Settler of West Haven.' };
  }
  const [openRows] = await pool.query(
    `SELECT app_number, status FROM wh_applications
     WHERE discord_id = ? AND status IN ('pending', 'under_review', 'interview', 'more_info', 'on_hold')
     ORDER BY id DESC LIMIT 1`,
    [member.id]
  );
  if (openRows.length > 0) {
    return { ok: false, reason: `You already have an open application (**${openRows[0].app_number}**, status: \`${openRows[0].status}\`).` };
  }
  const [deniedRows] = await pool.query(
    `SELECT app_number, reapply_after FROM wh_applications
     WHERE discord_id = ? AND status = 'denied' AND reapply_after > NOW()
     ORDER BY id DESC LIMIT 1`,
    [member.id]
  );
  if (deniedRows.length > 0) {
    return { ok: false, reason: `Your previous application (**${deniedRows[0].app_number}**) was denied. Reapply after ${formatIST(deniedRows[0].reapply_after)}.` };
  }
  return { ok: true };
}

async function ensurePanels(ctx) {
  const { client, config, settings } = ctx;

  // Rules notice-board + language buttons + Sign the Ledger
  const rulesCh = await client.channels.fetch(config.channels.rules).catch(() => null);
  if (rulesCh && rulesCh.isTextBased()) {
    const msgs = await rulesCh.messages.fetch({ limit: 20 }).catch(() => null);
    const exists = msgs?.some(
      (m) => m.author.id === client.user.id && m.components.some((r) => r.components.some((c) => c.customId === 'app:sign_ledger'))
    );
    if (!exists) {
      const notices = (settings.applications.rulesNotices || []).map((n) =>
        createEmbed(settings, {
          title: `📜 ${n.title}`,
          description: `\n${n.body}\n`,
          colorKey: 'parchment',
        })
      );
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('app:sign_ledger').setLabel('Sign the Ledger (18+)').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('app:rules_lang:ta').setLabel('தமிழ்').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('app:rules_lang:ml').setLabel('മലയാളം').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('app:rules_lang:en').setLabel('English').setStyle(ButtonStyle.Secondary)
      );
      await rulesCh.send({ embeds: notices, components: [row] });
    }
  }

  // Apply channel: hide from unverified + Apply & Check My Application buttons
  const applyCh = await client.channels.fetch(config.channels.apply).catch(() => null);
  if (applyCh && applyCh.isTextBased()) {
    if (config.roles.unverified) {
      const ow = applyCh.permissionOverwrites.cache.get(config.roles.unverified);
      if (!ow || !ow.deny.has('ViewChannel')) {
        await applyCh.permissionOverwrites.edit(config.roles.unverified, { ViewChannel: false }).catch(() => {});
      }
    }
    const msgs = await applyCh.messages.fetch({ limit: 20 }).catch(() => null);
    const exists = msgs?.some(
      (m) => m.author.id === client.user.id && m.components.some((r) => r.components.some((c) => c.customId === 'app:start'))
    );
    if (!exists) {
      const embed = createEmbed(settings, {
        title: '🐎 APPLY FOR ENTRY TO WEST HAVEN',
        description:
          'Welcome to the frontier of **1899**. Every settler begins their journey here.',
        colorKey: 'leather',
        fields: [
          {
            name: 'How It Works',
            value:
              '1. Click **Apply for Entry** and complete the 2-page character ledger.\n\n' +
              '2. A private channel will open with your live application tracker.\n\n' +
              '3. Use **Check My Application** anytime to view your status.',
            inline: false,
          },
        ],
      });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('app:start').setLabel('Apply for Entry').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('app:check_status').setLabel('Check My Application').setStyle(ButtonStyle.Secondary)
      );
      await applyCh.send({ embeds: [embed], components: [row] });
    }
  }
}

module.exports = {
  name: 'applications',

  async init(ctx) {
    await ensurePanels(ctx);

    // Every 15m: >24h reminder to staff, interview 15m reminder, 24h close-to-applicant, 7d delete, 7d expire
    cron.schedule('*/15 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      try {
        // 24h waiting reminder to staff
        const [waitApps] = await ctx.pool.query(
          `SELECT id, app_number, discord_id FROM wh_applications
           WHERE status = 'pending' AND reminded_24h = 0 AND created_at <= DATE_SUB(NOW(), INTERVAL 24 HOUR)`
        );
        if (waitApps.length > 0) {
          const staffApps = await ctx.client.channels.fetch(ctx.config.channels.applications).catch(() => null);
          for (const a of waitApps) {
            await ctx.pool.query('UPDATE wh_applications SET reminded_24h = 1 WHERE id = ?', [a.id]);
            if (staffApps && staffApps.isTextBased()) {
              await staffApps.send({
                embeds: [warnEmbed(ctx.settings, 'APPLICATION WAITING > 24H', `**${a.app_number}** (<@${a.discord_id}>) has been waiting over 24 hours.`)],
              }).catch(() => {});
            }
          }
        }

        // Interview 15m reminder
        const [slots] = await ctx.pool.query(
          `SELECT s.id, s.application_id, s.staff_id, s.slot_time, a.discord_id, a.app_number, a.channel_id
           FROM wh_application_slots s
           JOIN wh_applications a ON a.id = s.application_id
           WHERE s.selected = 1 AND s.reminded_15m = 0 AND s.slot_time <= DATE_ADD(NOW(), INTERVAL 15 MINUTE) AND s.slot_time > NOW()`
        );
        for (const sl of slots) {
          await ctx.pool.query('UPDATE wh_application_slots SET reminded_15m = 1 WHERE id = ?', [sl.id]);
          const ch = sl.channel_id ? await ctx.client.channels.fetch(sl.channel_id).catch(() => null) : null;
          if (ch && ch.isTextBased()) {
            await ch.send({
              content: `<@${sl.discord_id}> <@${sl.staff_id}>`,
              embeds: [warnEmbed(ctx.settings, 'INTERVIEW IN 15 MINUTES', `Interview for **${sl.app_number}** starts at ${formatIST(sl.slot_time)}.`)],
            }).catch(() => {});
          }
        }

        // Close applicant access 24h after decision
        const [toHide] = await ctx.pool.query(
          `SELECT id, discord_id, channel_id FROM wh_applications
           WHERE status IN ('approved', 'denied') AND channel_deleted = 0 AND close_applicant_at IS NOT NULL AND close_applicant_at <= NOW()`
        );
        for (const a of toHide) {
          if (a.channel_id) {
            const ch = await ctx.client.channels.fetch(a.channel_id).catch(() => null);
            if (ch) await ch.permissionOverwrites.delete(a.discord_id, '24h post-decision close').catch(() => {});
          }
          await ctx.pool.query('UPDATE wh_applications SET close_applicant_at = NULL WHERE id = ?', [a.id]);
        }

        // Expire applications with no reply after 7 days
        const expDays = ctx.settings.applications.expireNoReplyDays || 7;
        const [expiredApps] = await ctx.pool.query(
          `SELECT * FROM wh_applications
           WHERE status IN ('more_info', 'interview') AND updated_at <= DATE_SUB(NOW(), INTERVAL ? DAY)`,
          [expDays]
        );
        for (const a of expiredApps) {
          await updateApplicationStatus(ctx, a, {
            toStatus: 'expired',
            changedBy: ctx.client.user.id,
            note: `No response after ${expDays} days`,
            extraSql: `delete_channel_at = DATE_ADD(NOW(), INTERVAL 7 DAY)`,
          });
          if (a.channel_id) {
            const ch = await ctx.client.channels.fetch(a.channel_id).catch(() => null);
            if (ch) await ch.permissionOverwrites.delete(a.discord_id, 'Application expired').catch(() => {});
          }
          const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
          const m = guild ? await guild.members.fetch(a.discord_id).catch(() => null) : null;
          if (m && ctx.config.roles.applicant) await m.roles.remove(ctx.config.roles.applicant).catch(() => {});
        }

        // Delete application channel 7 days after decision
        const [toDel] = await ctx.pool.query(
          `SELECT id, channel_id FROM wh_applications
           WHERE channel_deleted = 0 AND delete_channel_at IS NOT NULL AND delete_channel_at <= NOW()`
        );
        for (const a of toDel) {
          if (a.channel_id) {
            const ch = await ctx.client.channels.fetch(a.channel_id).catch(() => null);
            if (ch) await ch.delete('7 days post-decision').catch(() => {});
          }
          await ctx.pool.query('UPDATE wh_applications SET channel_deleted = 1 WHERE id = ?', [a.id]);
        }
      } catch (err) {
        console.error('[Applications Cron] Error:', err.message);
      }
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('application')
        .setDescription('Application status and staff lookup')
        .addSubcommand((s) => s.setName('status').setDescription('Check your latest application status'))
        .addSubcommand((s) => s.setName('withdraw').setDescription('Withdraw your currently open application'))
        .addSubcommand((s) =>
          s
            .setName('lookup')
            .setDescription('Staff: look up past applications for a user')
            .addUserOption((o) => o.setName('user').setDescription('User to look up').setRequired(true))
        )
        .addSubcommand((s) => s.setName('stats').setDescription('Staff: view weekly application stats')),

      async execute(interaction, ctx) {
        const sub = interaction.options.getSubcommand();

        if (sub === 'status') {
          const [rows] = await ctx.pool.query(
            `SELECT * FROM wh_applications WHERE discord_id = ? ORDER BY id DESC LIMIT 1`,
            [interaction.user.id]
          );
          if (!rows[0]) {
            return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'NO APPLICATION', 'You have not submitted an application yet.')], flags: MessageFlags.Ephemeral });
          }
          return interaction.reply({ embeds: [await buildTrackerEmbed(ctx, rows[0])], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'withdraw') {
          const [rows] = await ctx.pool.query(
            `SELECT * FROM wh_applications
             WHERE discord_id = ? AND status IN ('pending', 'under_review', 'interview', 'more_info', 'on_hold')
             ORDER BY id DESC LIMIT 1`,
            [interaction.user.id]
          );
          const appRow = rows[0];
          if (!appRow) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NO OPEN APPLICATION', 'You have no open application to withdraw.')], flags: MessageFlags.Ephemeral });
          }
          await updateApplicationStatus(ctx, appRow, {
            toStatus: 'withdrawn',
            changedBy: interaction.user.id,
            note: 'Withdrawn by applicant',
            extraSql: 'delete_channel_at = DATE_ADD(NOW(), INTERVAL 1 DAY)',
          });
          if (ctx.config.roles.applicant && interaction.member.roles.cache.has(ctx.config.roles.applicant)) {
            await interaction.member.roles.remove(ctx.config.roles.applicant, 'Application withdrawn').catch(() => {});
          }
          if (appRow.channel_id) {
            const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
            if (ch) await ch.permissionOverwrites.delete(interaction.user.id, 'Application withdrawn').catch(() => {});
          }
          return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'WITHDRAWN', `Withdrew **${appRow.app_number}**.`)], flags: MessageFlags.Ephemeral });
        }

        if (!ctx.perms.isStaff(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'lookup') {
          const target = interaction.options.getUser('user', true);
          const [rows] = await ctx.pool.query(
            `SELECT app_number, id, status, character_name, decided_by, decided_at, public_reason, reapply_after, created_at
             FROM wh_applications WHERE discord_id = ? ORDER BY id DESC LIMIT 10`,
            [target.id]
          );
          if (rows.length === 0) {
            return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'APPLICATION LOOKUP', `No applications for <@${target.id}>.`)], flags: MessageFlags.Ephemeral });
          }
          const lines = rows.map((r) => `**${r.app_number || `#${r.id}`}** — \`${r.status}\` | **${r.character_name || 'N/A'}** (${formatIST(r.created_at)})`);
          return interaction.reply({ embeds: [createEmbed(ctx.settings, { title: `APPLICATIONS — ${target.username}`, description: lines.join('\n'), colorKey: 'parchment' })], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'stats') {
          const [[counts]] = await ctx.pool.query(
            `SELECT
               SUM(CASE WHEN status IN ('pending','under_review','interview','more_info','on_hold') THEN 1 ELSE 0 END) AS open_cnt,
               SUM(CASE WHEN status = 'approved' AND decided_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS approved_7d,
               SUM(CASE WHEN status = 'denied' AND decided_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS denied_7d,
               ROUND(AVG(CASE WHEN decided_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, created_at, decided_at) END), 1) AS avg_hours
             FROM wh_applications`
          );
          return interaction.reply({
            embeds: [
              createEmbed(ctx.settings, {
                title: 'APPLICATION LEDGER STATS',
                colorKey: 'gold',
                fields: [
                  { name: 'Open', value: String(counts.open_cnt || 0), inline: true },
                  { name: 'Approved (7d)', value: String(counts.approved_7d || 0), inline: true },
                  { name: 'Denied (7d)', value: String(counts.denied_7d || 0), inline: true },
                  { name: 'Avg Wait', value: `${counts.avg_hours ?? 'N/A'} h`, inline: true },
                ],
              }),
            ],
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },
  ],

  buttons: [
    {
      prefix: 'app:rules_lang:',
      async execute(interaction, ctx) {
        const lang = interaction.customId.split(':')[2];
        const notices = (ctx.settings.applications.rulesNotices || []).map((n) => `**${n.title}**\n${n.body}`).join('\n\n');
        return interaction.reply({
          embeds: [
            infoEmbed(
              ctx.settings,
              lang === 'ta' ? 'விதிகள் (தமிழ்)' : lang === 'ml' ? 'നിയമങ്ങൾ (മലയാളം)' : 'WEST HAVEN RULES',
              `${notices}\n\n${t(lang, 'rules.ledger_signed', { apply: `<#${ctx.config.channels.apply}>` })}`
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      customId: 'app:sign_ledger',
      async execute(interaction, ctx) {
        const modal = new ModalBuilder()
          .setCustomId('app:age_confirm_modal')
          .setTitle('Sign the Ledger (18+ Confirmation)')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('confirm')
                .setLabel('Type YES to confirm you are 18+ and agree')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('YES')
                .setRequired(true)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      customId: 'app:check_status',
      async execute(interaction, ctx) {
        const [rows] = await ctx.pool.query(`SELECT * FROM wh_applications WHERE discord_id = ? ORDER BY id DESC LIMIT 1`, [interaction.user.id]);
        if (!rows[0]) {
          return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'NO APPLICATION', 'You have not submitted an application yet.')], flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({ embeds: [await buildTrackerEmbed(ctx, rows[0])], flags: MessageFlags.Ephemeral });
      },
    },

    {
      customId: 'app:start',
      async execute(interaction, ctx) {
        const check = await checkEligibility(interaction.member, ctx);
        if (!check.ok) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'CANNOT APPLY', check.reason)], flags: MessageFlags.Ephemeral });
        }
        const p1 = ctx.settings.applications.questions.filter((q) => q.page === 1);
        return interaction.showModal(buildQuestionsModal('app:modal_page1', 'West Haven Entry (Page 1 of 2)', p1));
      },
    },

    {
      customId: 'app:page2_btn',
      async execute(interaction, ctx) {
        const draft = drafts.get(interaction.user.id);
        if (!draft || draft.expiresAt < Date.now()) {
          drafts.delete(interaction.user.id);
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'DRAFT EXPIRED', 'Please click Apply for Entry again.')], flags: MessageFlags.Ephemeral });
        }
        const p2 = ctx.settings.applications.questions.filter((q) => q.page === 2);
        return interaction.showModal(buildQuestionsModal('app:modal_page2', 'West Haven Entry (Page 2 of 2)', p2));
      },
    },

    {
      prefix: 'app:review:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow || appRow.discord_id === interaction.user.id) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT ALLOWED', 'Application not found or you cannot review your own application.')], flags: MessageFlags.Ephemeral });
        }
        await updateApplicationStatus(ctx, appRow, {
          toStatus: 'under_review',
          changedBy: interaction.user.id,
          extraSql: 'reviewer_id = ?',
          extraParams: [interaction.user.id],
        });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'REVIEW STARTED', `You are now reviewing **${appRow.app_number}**.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      prefix: 'app:approve:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow || appRow.discord_id === interaction.user.id) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT ALLOWED', 'Cannot approve your own application or application missing.')], flags: MessageFlags.Ephemeral });
        }
        if (['approved', 'denied', 'withdrawn', 'expired'].includes(appRow.status)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ALREADY DECIDED', 'This application is already closed.')], flags: MessageFlags.Ephemeral });
        }
        if (ctx.perms.isTraineeOnly(interaction.member) && ctx.staffTools?.requestCosign) {
          const cid = await ctx.staffTools.requestCosign(ctx, {
            traineeId: interaction.user.id,
            actionType: 'app_approve',
            payload: { appId, discordId: appRow.discord_id },
            summary: `Approve application **${appRow.app_number}** (<@${appRow.discord_id}>)`,
          });
          return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'CO-SIGN REQUESTED', `Sent co-sign request **#${cid}** to Moderator+.`)], flags: MessageFlags.Ephemeral });
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const member = await interaction.guild.members.fetch(appRow.discord_id).catch(() => null);
        if (member) {
          if (ctx.config.roles.applicant) await member.roles.remove(ctx.config.roles.applicant).catch(() => {});
          if (ctx.config.roles.whitelisted) await member.roles.add(ctx.config.roles.whitelisted).catch(() => {});
        }

        const closeH = ctx.settings.applications.closeApplicantHours || 24;
        const delD = ctx.settings.applications.deleteChannelDays || 7;
        await updateApplicationStatus(ctx, appRow, {
          toStatus: 'approved',
          changedBy: interaction.user.id,
          extraSql: `decided_by = ?, decided_at = NOW(), close_applicant_at = DATE_ADD(NOW(), INTERVAL ? HOUR), delete_channel_at = DATE_ADD(NOW(), INTERVAL ? DAY)`,
          extraParams: [interaction.user.id, closeH, delD],
        });

        const lang = member ? getUserLang(member) : 'en';
        const grantedEmbed = notifyEmbed(ctx.settings, {
          title: `📜 ${t(lang, 'app.approved_title')}`,
          summary: `Application **${appRow.app_number || `#${appId}`}** has been approved!`,
          details: t(lang, 'app.approved_body', { appNumber: appRow.app_number || `#${appId}` }),
          colorKey: 'sage',
        });

        if (appRow.channel_id) {
          const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
          if (ch && ch.isTextBased()) await ch.send({ content: `<@${appRow.discord_id}>`, embeds: [grantedEmbed] }).catch(() => {});
        }

        let dmSent = true;
        if (member) {
          await member.send({ embeds: [grantedEmbed] }).catch(() => { dmSent = false; });
        } else dmSent = false;

        if (appRow.staff_message_id) {
          const staffCh = await ctx.client.channels.fetch(ctx.config.channels.applications).catch(() => null);
          const staffMsg = staffCh ? await staffCh.messages.fetch(appRow.staff_message_id).catch(() => null) : null;
          if (staffMsg) await staffMsg.edit({ components: buildStaffButtons(appId, true) }).catch(() => {});
        }

        await ctx.logger.log('applications', { title: `${appRow.app_number} APPROVED`, description: `<@${appRow.discord_id}> approved by <@${interaction.user.id}> (DM: ${dmSent ? 'Yes' : 'No'}).`, colorKey: 'sage' }, { actorId: interaction.user.id, targetId: appRow.discord_id, action: 'app_approve' });
        return interaction.editReply({ embeds: [successEmbed(ctx.settings, 'APPROVED', `Granted entry to <@${appRow.discord_id}>.`)] });
      },
    },

    {
      prefix: 'app:deny:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const modal = new ModalBuilder()
          .setCustomId(`app:deny_modal:${appId}`)
          .setTitle(`Deny Application #${appId}`)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('reason').setLabel('Public-safe denial reason').setStyle(TextInputStyle.Paragraph).setRequired(true)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      prefix: 'app:hold:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow) return;
        await updateApplicationStatus(ctx, appRow, { toStatus: 'on_hold', changedBy: interaction.user.id, note: 'Placed on hold by staff' });
        return interaction.reply({ embeds: [warnEmbed(ctx.settings, 'ON HOLD', `${appRow.app_number} placed on hold.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      prefix: 'app:moreinfo:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const modal = new ModalBuilder()
          .setCustomId(`app:moreinfo_modal:${appId}`)
          .setTitle('Request More Info')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('note').setLabel('What details do you need?').setStyle(TextInputStyle.Paragraph).setRequired(true)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      prefix: 'app:interview:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const appId = Number(interaction.customId.split(':')[2]);
        const modal = new ModalBuilder()
          .setCustomId(`app:interview_modal:${appId}`)
          .setTitle('Propose Interview Slots (IST)')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('slot1').setLabel('Slot 1 (YYYY-MM-DD HH:MM IST)').setStyle(TextInputStyle.Short).setPlaceholder('2026-12-12 20:00').setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('slot2').setLabel('Slot 2 (YYYY-MM-DD HH:MM IST)').setStyle(TextInputStyle.Short).setPlaceholder('2026-12-12 21:00').setRequired(false)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      prefix: 'app:pick_slot:',
      async execute(interaction, ctx) {
        const [, , appIdStr, slotIdStr] = interaction.customId.split(':');
        const appId = Number(appIdStr);
        const slotId = Number(slotIdStr);
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow || appRow.discord_id !== interaction.user.id) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT ALLOWED', 'Only the applicant can pick a slot.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_application_slots SET selected = 1 WHERE id = ? AND application_id = ?', [slotId, appId]);
        const [[slot]] = await ctx.pool.query('SELECT * FROM wh_application_slots WHERE id = ?', [slotId]);
        return interaction.update({
          embeds: [successEmbed(ctx.settings, 'INTERVIEW SCHEDULED', `Confirmed for **${formatIST(slot.slot_time)}**. You will get a reminder 15 minutes before.`)],
          components: [],
        });
      },
    },
  ],

  modals: [
    {
      customId: 'app:age_confirm_modal',
      async execute(interaction, ctx) {
        const val = interaction.fields.getTextInputValue('confirm').trim().toUpperCase();
        if (val !== 'YES') {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'CONFIRMATION REQUIRED', 'You must type **YES** to confirm you are 18+ and agree to the rules.')], flags: MessageFlags.Ephemeral });
        }
        const member = interaction.member;
        if (ctx.config.roles.unverified && member.roles.cache.has(ctx.config.roles.unverified)) {
          await member.roles.remove(ctx.config.roles.unverified, 'Signed ledger').catch(() => {});
        }
        if (ctx.config.roles.age_verified && !member.roles.cache.has(ctx.config.roles.age_verified)) {
          await member.roles.add(ctx.config.roles.age_verified, 'Confirmed 18+').catch(() => {});
        }
        return interaction.reply({
          embeds: [successEmbed(ctx.settings, 'LEDGER SIGNED', t(member, 'rules.ledger_signed', { apply: `<#${ctx.config.channels.apply}>` }))],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      customId: 'app:modal_page1',
      async execute(interaction, ctx) {
        const p1 = ctx.settings.applications.questions.filter((q) => q.page === 1);
        const answers = {};
        for (const q of p1) answers[q.id] = interaction.fields.getTextInputValue(q.id).trim();
        drafts.set(interaction.user.id, { answers, expiresAt: Date.now() + (ctx.settings.applications.draftTtlMinutes || 30) * 60_000 });
        return interaction.reply({
          embeds: [infoEmbed(ctx.settings, 'PAGE 1 SAVED', 'Click **Continue to Page 2** below to finish your application.')],
          components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('app:page2_btn').setLabel('Continue to Page 2').setStyle(ButtonStyle.Primary))],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      customId: 'app:modal_page2',
      async execute(interaction, ctx) {
        const draft = drafts.get(interaction.user.id);
        if (!draft || draft.expiresAt < Date.now()) {
          drafts.delete(interaction.user.id);
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'DRAFT EXPIRED', 'Please start again.')], flags: MessageFlags.Ephemeral });
        }
        drafts.delete(interaction.user.id);

        const check = await checkEligibility(interaction.member, ctx);
        if (!check.ok) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'CANNOT APPLY', check.reason)], flags: MessageFlags.Ephemeral });

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const p2 = ctx.settings.applications.questions.filter((q) => q.page === 2);
        const allAnswers = { ...draft.answers };
        for (const q of p2) allAnswers[q.id] = interaction.fields.getTextInputValue(q.id).trim();

        const appNumber = await nextNumber(ctx.pool, 'APP', 'APP', 4);
        const charName = (allAnswers.character_name || '').slice(0, 100);

        if (ctx.config.roles.applicant) await interaction.member.roles.add(ctx.config.roles.applicant, `Submitted ${appNumber}`).catch(() => {});

        // Create private application channel in 📝 APPLICATIONS OFFICE
        const overwrites = [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        ];
        if (ctx.config.botRoleId) {
          overwrites.push({ id: ctx.config.botRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory] });
        }
        for (const rk of ['support', 'moderator', 'admin', 'head_admin', 'owner']) {
          if (ctx.config.roles[rk]) {
            overwrites.push({ id: ctx.config.roles[rk], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] });
          }
        }

        const appChannel = await interaction.guild.channels.create({
          name: `📝-application-${appNumber.replace('APP-', '')}`.toLowerCase(),
          type: ChannelType.GuildText,
          parent: ctx.config.categories.applications_office,
          permissionOverwrites: overwrites,
          reason: `Whitelist application ${appNumber}`,
        });

        const [res] = await ctx.pool.query(
          `INSERT INTO wh_applications (app_number, discord_id, discord_tag, status, answers, character_name, channel_id)
           VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
          [appNumber, interaction.user.id, interaction.user.tag, JSON.stringify(allAnswers), charName, appChannel.id]
        );
        const appId = res.insertId;
        await ctx.pool.query(
          `INSERT INTO wh_application_history (application_id, changed_by, from_status, to_status, note) VALUES (?, ?, NULL, 'pending', 'Application submitted')`,
          [appId, interaction.user.id]
        );

        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        const trackerMsg = await appChannel.send({ content: `<@${interaction.user.id}>`, embeds: [await buildTrackerEmbed(ctx, appRow)] });
        await trackerMsg.pin().catch(() => {});
        await ctx.pool.query('UPDATE wh_applications SET tracker_message_id = ? WHERE id = ?', [trackerMsg.id, appId]);

        const fields = ctx.settings.applications.questions.map((q) => ({
          name: q.label,
          value: (allAnswers[q.id] || 'N/A').slice(0, 1024),
          inline: q.style === 'short',
        }));

        const staffCh = await ctx.client.channels.fetch(ctx.config.channels.applications).catch(() => null);
        if (staffCh && staffCh.isTextBased()) {
          const staffMsg = await staffCh.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: `${appNumber} — PENDING REVIEW`,
                description: `Applicant: <@${interaction.user.id}> | Channel: <#${appChannel.id}>`,
                colorKey: 'gold',
                fields,
              }),
            ],
            components: buildStaffButtons(appId),
          });
          await ctx.pool.query('UPDATE wh_applications SET staff_message_id = ? WHERE id = ?', [staffMsg.id, appId]);
        }

        await ctx.logger.log('applications', { title: `${appNumber} SUBMITTED`, description: `<@${interaction.user.id}> (${charName})`, colorKey: 'parchment' }, { actorId: interaction.user.id, action: 'app_submit' });
        return interaction.editReply({
          embeds: [successEmbed(ctx.settings, `${appNumber} SUBMITTED`, t(interaction.member, 'app.submitted', { appNumber, channel: `<#${appChannel.id}>` }))],
        });
      },
    },

    {
      prefix: 'app:deny_modal:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return;
        const appId = Number(interaction.customId.split(':')[2]);
        const reason = interaction.fields.getTextInputValue('reason').trim();
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow) return;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const cd = ctx.settings.applications.denialCooldownDays || 7;
        const closeH = ctx.settings.applications.closeApplicantHours || 24;
        const delD = ctx.settings.applications.deleteChannelDays || 7;

        await updateApplicationStatus(ctx, appRow, {
          toStatus: 'denied',
          changedBy: interaction.user.id,
          note: reason,
          extraSql: `public_reason = ?, denial_reason = ?, decided_by = ?, decided_at = NOW(), reapply_after = DATE_ADD(NOW(), INTERVAL ? DAY), close_applicant_at = DATE_ADD(NOW(), INTERVAL ? HOUR), delete_channel_at = DATE_ADD(NOW(), INTERVAL ? DAY)`,
          extraParams: [reason, reason, interaction.user.id, cd, closeH, delD],
        });

        const [[refreshed]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        const member = await interaction.guild.members.fetch(appRow.discord_id).catch(() => null);
        if (member && ctx.config.roles.applicant) await member.roles.remove(ctx.config.roles.applicant).catch(() => {});

        const lang = member ? getUserLang(member) : 'en';
        const denyEmbed = errorEmbed(
          ctx.settings,
          t(lang, 'app.denied_title'),
          t(lang, 'app.denied_body', {
            appNumber: appRow.app_number || `#${appId}`,
            reason,
            reapplyDate: formatIST(refreshed.reapply_after),
          })
        );
        if (member) await member.send({ embeds: [denyEmbed] }).catch(() => {});
        if (appRow.channel_id) {
          const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
          if (ch && ch.isTextBased()) await ch.send({ embeds: [denyEmbed] }).catch(() => {});
        }
        return interaction.editReply({ embeds: [successEmbed(ctx.settings, 'DENIED', `Denied **${appRow.app_number}**.`)] });
      },
    },

    {
      prefix: 'app:moreinfo_modal:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return;
        const appId = Number(interaction.customId.split(':')[2]);
        const note = interaction.fields.getTextInputValue('note').trim();
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow) return;

        await updateApplicationStatus(ctx, appRow, { toStatus: 'more_info', changedBy: interaction.user.id, note });
        if (appRow.channel_id) {
          const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
          if (ch && ch.isTextBased()) {
            await ch.send({ content: `<@${appRow.discord_id}>`, embeds: [warnEmbed(ctx.settings, 'MORE INFO NEEDED', note)] }).catch(() => {});
          }
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'REQUEST SENT', `Asked <@${appRow.discord_id}> for more details.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      prefix: 'app:interview_modal:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return;
        const appId = Number(interaction.customId.split(':')[2]);
        const [[appRow]] = await ctx.pool.query('SELECT * FROM wh_applications WHERE id = ?', [appId]);
        if (!appRow) return;

        const rawSlots = [
          interaction.fields.getTextInputValue('slot1').trim(),
          interaction.fields.getTextInputValue('slot2').trim(),
        ].filter(Boolean);

        const row = new ActionRowBuilder();
        for (const s of rawSlots) {
          const iso = s.replace(' ', 'T') + ':00+05:30';
          const dt = new Date(iso);
          if (Number.isNaN(dt.getTime())) continue;
          const [ins] = await ctx.pool.query(
            `INSERT INTO wh_application_slots (application_id, staff_id, slot_time) VALUES (?, ?, ?)`,
            [appId, interaction.user.id, dt]
          );
          row.addComponents(
            new ButtonBuilder().setCustomId(`app:pick_slot:${appId}:${ins.insertId}`).setLabel(s).setStyle(ButtonStyle.Primary)
          );
        }

        if (row.components.length === 0) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'INVALID TIME', 'Use YYYY-MM-DD HH:MM format.')], flags: MessageFlags.Ephemeral });
        }

        await updateApplicationStatus(ctx, appRow, { toStatus: 'interview', changedBy: interaction.user.id, note: 'Interview slots proposed' });
        if (appRow.channel_id) {
          const ch = await ctx.client.channels.fetch(appRow.channel_id).catch(() => null);
          if (ch && ch.isTextBased()) {
            await ch.send({
              content: `<@${appRow.discord_id}>`,
              embeds: [warnEmbed(ctx.settings, 'INTERVIEW INVITATION', `Pick a time slot below. When it's time, wait for a Marshal to move you into <#${ctx.config.channels.interview_room}>.`)],
              components: [row],
            }).catch(() => {});
          }
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'SLOTS SENT', 'Interview slot picker posted in application channel.')], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  events: [
    {
      event: Events.MessageCreate,
      async execute(message, ctx) {
        if (message.author.bot || message.guildId !== ctx.config.guildId) return;
        const [rows] = await ctx.pool.query(
          `SELECT * FROM wh_applications WHERE channel_id = ? AND status = 'more_info' AND discord_id = ? LIMIT 1`,
          [message.channelId, message.author.id]
        );
        if (rows[0]) {
          await updateApplicationStatus(ctx, rows[0], { toStatus: 'under_review', changedBy: message.author.id, note: 'Applicant provided requested info' });
        }
      },
    },
  ],
};
