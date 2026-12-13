/**
 * ============================================================================
 * Stage 4 — Ticket System ("Telegrams") Module
 * ============================================================================
 * Sequential WH-0001 numbering, strict per-type & per-ticket permissions,
 * HTML transcripts, separate accused DMs, pending in-game notifications,
 * SLA reminders/auto-close, and weekly staff summary.
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ActionRowBuilder,
  AttachmentBuilder,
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
const { generateTranscriptHtml } = require('./transcript');

function extractDiscordId(input) {
  if (!input) return null;
  const match = String(input).trim().match(/^(?:<@!?)?(\d{17,20})>?$/);
  return match ? match[1] : null;
}

async function getExcludedStaffForTicket(ctx, type, reporterDiscordId, accusedInput) {
  const excluded = new Set();

  if (type === 'ban_appeal') {
    try {
      const [bans] = await ctx.pool.query(
        `SELECT staff_discord_id FROM wh_moderation
         WHERE target_discord_id = ? AND action = 'ban' AND active = 1
         ORDER BY id DESC LIMIT 1`,
        [reporterDiscordId]
      );
      if (bans[0]?.staff_discord_id) {
        excluded.add(bans[0].staff_discord_id);
      }
    } catch {
      // wh_moderation may not exist yet if Stage 5 migration hasn't run
    }
  }

  if (type === 'staff_complaint' && accusedInput) {
    const id = extractDiscordId(accusedInput);
    if (id) excluded.add(id);
  }

  return excluded;
}

async function canAccessTicketAsStaff(member, ticket, ctx) {
  if (!member || !ticket) return false;
  if (ticket.type === 'ban_appeal' && !ctx.perms.isHeadAdmin(member)) {
    return false;
  }
  if (ticket.escalated && !ctx.perms.isAdmin(member)) {
    return false;
  }
  if (!ctx.perms.canHandleTicketType(member, ticket.type)) {
    return false;
  }

  // Enforce ban-appeal issuer exclusion & staff-complaint accused exclusion
  if (ticket.type === 'ban_appeal') {
    const excluded = await getExcludedStaffForTicket(ctx, 'ban_appeal', ticket.reporter_discord_id);
    if (excluded.has(member.id)) return false;
  }
  if (ticket.type === 'staff_complaint') {
    const [acc] = await ctx.pool.query(
      'SELECT discord_id FROM wh_ticket_accused WHERE ticket_id = ? AND discord_id = ?',
      [ticket.id, member.id]
    );
    if (acc.length > 0 && member.id !== member.guild.ownerId) return false;
  }

  return true;
}

async function getOpenCategory(guild, ctx) {
  const maxCh = ctx.settings.tickets.maxChannelsPerCategory || 50;
  const baseCatId = ctx.config.categories.open_telegrams;
  const baseCat = guild.channels.cache.get(baseCatId) || (await guild.channels.fetch(baseCatId).catch(() => null));
  if (baseCat && guild.channels.cache.filter((c) => c.parentId === baseCat.id).size < maxCh) {
    return baseCat;
  }

  for (let i = 2; i <= 10; i++) {
    const name = `📂 Open Telegrams ${i}`;
    let cat = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === name);
    if (!cat) {
      cat = await guild.channels.create({
        name,
        type: ChannelType.GuildCategory,
        permissionOverwrites: baseCat ? baseCat.permissionOverwrites.cache.map((o) => o) : [],
        reason: 'Open Telegrams overflow category',
      });
    }
    if (guild.channels.cache.filter((c) => c.parentId === cat.id).size < maxCh) {
      return cat;
    }
  }
  return baseCat;
}

async function nextTicketNumber(ctx) {
  return nextNumber(ctx.pool, 'WH', 'WH', 4);
}

async function recordStatusChange(ctx, ticket, changedBy, toStatus, note = null) {
  const fromStatus = ticket.status;
  await ctx.pool.query(
    `UPDATE wh_tickets SET status = ?, last_activity_at = NOW() WHERE id = ?`,
    [toStatus, ticket.id]
  );
  await ctx.pool.query(
    `INSERT INTO wh_ticket_status_history (ticket_id, changed_by, from_status, to_status, note)
     VALUES (?, ?, ?, ?, ?)`,
    [ticket.id, changedBy, fromStatus, toStatus, note]
  );
  ticket.status = toStatus;

  if (ticket.channel_id) {
    const ch = await ctx.client.channels.fetch(ticket.channel_id).catch(() => null);
    if (ch && ch.isTextBased()) {
      await ch.send({
        embeds: [
          infoEmbed(
            ctx.settings,
            `Status Updated — ${ticket.ticket_number}`,
            `Status changed from **${fromStatus}** to **${toStatus}** by <@${changedBy}>.${note ? `\nNote: ${note}` : ''}`
          ),
        ],
      }).catch(() => {});
    }
  }

  // DM reporter on status change
  const reporter = await ctx.client.users.fetch(ticket.reporter_discord_id).catch(() => null);
  if (reporter) {
    await reporter.send({
      embeds: [
        infoEmbed(
          ctx.settings,
          `Telegram ${ticket.ticket_number} Update`,
          `Your telegram (**${ticket.subject}**) status changed from **${fromStatus}** to **${toStatus}**.`
        ),
      ],
    }).catch(() => {});
  }
}

async function createTicketCore(ctx, { guild, reporterId, reporterCitizenId = null, type, subject, description, accusedRaw = null }) {
  const typeSpec = ctx.settings.ticketTypes[type];
  if (!typeSpec) throw new Error(`Unknown ticket type: ${type}`);

  const ticketNumber = await nextTicketNumber(ctx);
  const category = await getOpenCategory(guild, ctx);
  const excludedStaff = await getExcludedStaffForTicket(ctx, type, reporterId, accusedRaw);

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: reporterId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  if (ctx.config.botRoleId) {
    overwrites.push({
      id: ctx.config.botRoleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    });
  }

  for (const roleKey of typeSpec.handlingRoles) {
    const roleId = ctx.config.roles[roleKey];
    if (!roleId) continue;
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages,
      ],
    });
  }

  for (const staffId of excludedStaff) {
    overwrites.push({
      id: staffId,
      deny: [PermissionFlagsBits.ViewChannel],
    });
  }

  const chName = `📨-telegram-${ticketNumber.replace('WH-', '')}`.toLowerCase();
  const channel = await guild.channels.create({
    name: chName,
    type: ChannelType.GuildText,
    parent: category ? category.id : undefined,
    permissionOverwrites: overwrites,
    reason: `Telegram ${ticketNumber} opened by ${reporterId}`,
  });

  const [insertRes] = await ctx.pool.query(
    `INSERT INTO wh_tickets
     (ticket_number, type, status, reporter_discord_id, reporter_citizenid, subject, description, channel_id)
     VALUES (?, ?, 'Open', ?, ?, ?, ?, ?)`,
    [ticketNumber, type, reporterId, reporterCitizenId, subject, description, channel.id]
  );
  const ticketId = insertRes.insertId;

  await ctx.pool.query(
    `INSERT INTO wh_ticket_participants (ticket_id, discord_id, role_type, added_by)
     VALUES (?, ?, 'reporter', ?)`,
    [ticketId, reporterId, reporterId]
  );

  await ctx.pool.query(
    `INSERT INTO wh_ticket_status_history (ticket_id, changed_by, from_status, to_status, note)
     VALUES (?, ?, NULL, 'Open', 'Ticket created')`,
    [ticketId, reporterId]
  );

  if (accusedRaw) {
    const accusedDiscordId = extractDiscordId(accusedRaw);
    await ctx.pool.query(
      `INSERT INTO wh_ticket_accused (ticket_id, discord_id, citizenid, identifier_raw, added_by)
       VALUES (?, ?, ?, ?, ?)`,
      [ticketId, accusedDiscordId, accusedDiscordId ? null : accusedRaw, accusedRaw, reporterId]
    );
  }

  const embed = createEmbed(ctx.settings, {
    title: `📨 TELEGRAM RECEIVED — ${ticketNumber}`,
    description: `**Type:** ${typeSpec.label}\n**Subject:** ${subject}\n\n${description}`,
    colorKey: 'parchment',
    fields: [
      { name: 'Status', value: 'Open', inline: true },
      { name: 'Reporter', value: `<@${reporterId}>`, inline: true },
      { name: 'Created', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true },
    ],
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:claim:${ticketId}`)
      .setLabel('Claim')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`ticket:close:${ticketId}`)
      .setLabel('Close Telegram')
      .setStyle(ButtonStyle.Danger)
  );

  const panelMsg = await channel.send({
    content: `<@${reporterId}>`,
    embeds: [embed],
    components: [row],
  });
  await ctx.pool.query('UPDATE wh_tickets SET panel_message_id = ? WHERE id = ?', [panelMsg.id, ticketId]);

  await ctx.logger.log(
    'tickets',
    {
      title: `Telegram Opened — ${ticketNumber}`,
      description: `Type: **${typeSpec.label}**\nReporter: <@${reporterId}>\nChannel: <#${channel.id}>\nSubject: ${subject}`,
      colorKey: 'gold',
    },
    { actorId: reporterId, action: 'ticket_open', details: { ticketId, ticketNumber, type } }
  );

  return { ticketId, ticketNumber, channel };
}

async function deliverDmOrQueue(ctx, { discordId, citizenid = null, title, embed, components = [] }) {
  if (discordId) {
    const user = await ctx.client.users.fetch(discordId).catch(() => null);
    if (user) {
      try {
        await user.send({ embeds: [embed], components });
        return true;
      } catch {
        // Fall through to pending notification
      }
    }
  }

  await ctx.pool.query(
    `INSERT INTO wh_pending_notifications (discord_id, citizenid, title, message)
     VALUES (?, ?, ?, ?)`,
    [discordId || null, citizenid || null, title, embed.data?.description || title]
  );
  return false;
}

async function closeTicketCore(ctx, { ticket, closedBy, outcome, msgReporter, msgAccused = null, publicReason = null }) {
  const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
  const channel = ticket.channel_id ? await guild.channels.fetch(ticket.channel_id).catch(() => null) : null;

  // 1. Remove reporter and witness access immediately
  const [participants] = await ctx.pool.query(
    `SELECT discord_id FROM wh_ticket_participants
     WHERE ticket_id = ? AND role_type IN ('reporter', 'witness') AND active = 1`,
    [ticket.id]
  );
  if (channel) {
    for (const p of participants) {
      await channel.permissionOverwrites.delete(p.discord_id, 'Ticket closed').catch(() => {});
    }
    await channel.permissionOverwrites.delete(ticket.reporter_discord_id, 'Ticket closed').catch(() => {});
  }
  await ctx.pool.query(
    `UPDATE wh_ticket_participants SET active = 0, removed_at = NOW()
     WHERE ticket_id = ? AND role_type IN ('reporter', 'witness') AND active = 1`,
    [ticket.id]
  );

  // Record status change to Closed
  const prevStatus = ticket.status;
  await ctx.pool.query(
    `INSERT INTO wh_ticket_status_history (ticket_id, changed_by, from_status, to_status, note)
     VALUES (?, ?, ?, 'Closed', ?)`,
    [ticket.id, closedBy, prevStatus, `Outcome: ${outcome}`]
  );

  // 2. Generate HTML transcript -> DB + log_tickets
  const [messages] = await ctx.pool.query(
    `SELECT * FROM wh_ticket_messages WHERE ticket_id = ? ORDER BY id ASC`,
    [ticket.id]
  );
  const [history] = await ctx.pool.query(
    `SELECT * FROM wh_ticket_status_history WHERE ticket_id = ? ORDER BY id ASC`,
    [ticket.id]
  );

  const closedTicket = { ...ticket, status: 'Closed', outcome, closed_by: closedBy };
  const html = generateTranscriptHtml({ ticket: closedTicket, messages, history });
  const deleteDays = ctx.settings.tickets.closedDeleteDays || 7;

  await ctx.pool.query(
    `UPDATE wh_tickets
     SET status = 'Closed', outcome = ?, message_to_reporter = ?, message_to_accused = ?,
         transcript_html = ?, closed_by = ?, closed_at = NOW(),
         delete_after = DATE_ADD(NOW(), INTERVAL ? DAY), last_activity_at = NOW()
     WHERE id = ?`,
    [outcome, msgReporter, msgAccused, html, closedBy, deleteDays, ticket.id]
  );

  const logChannel = await ctx.client.channels.fetch(ctx.config.channels.log_tickets).catch(() => null);
  if (logChannel && logChannel.isTextBased()) {
    const file = new AttachmentBuilder(Buffer.from(html, 'utf8'), {
      name: `${ticket.ticket_number}-transcript.html`,
    });
    await logChannel.send({
      embeds: [
        infoEmbed(
          ctx.settings,
          `Transcript — ${ticket.ticket_number}`,
          `Outcome: **${outcome}**\nClosed by: <@${closedBy}>\nReporter: <@${ticket.reporter_discord_id}>`
        ),
      ],
      files: [file],
    }).catch(() => {});
  }

  // 3. DM reporter with number, outcome, message to reporter + 1-5 rating buttons (NO staff notes)
  const ratingRow = new ActionRowBuilder().addComponents(
    [1, 2, 3, 4, 5].map((n) =>
      new ButtonBuilder()
        .setCustomId(`ticket:rate:${ticket.id}:${n}`)
        .setLabel(`${n} ★`)
        .setStyle(ButtonStyle.Secondary)
    )
  );
  await deliverDmOrQueue(ctx, {
    discordId: ticket.reporter_discord_id,
    citizenid: ticket.reporter_citizenid,
    title: `Telegram ${ticket.ticket_number} Closed`,
    embed: notifyEmbed(ctx.settings, {
      title: `📨 TELEGRAM CLOSED — ${ticket.ticket_number}`,
      summary: `Subject: **${ticket.subject}**`,
      details: `**Outcome:** \`${outcome}\`\n\n**Message from Staff**\n${msgReporter}`,
      nextSteps: 'Optional: rate how your telegram was handled using the buttons below.',
      colorKey: 'sage',
    }),
    components: [ratingRow],
  });

  // 4. DM each accused SEPARATELY — NEVER reveal reporter
  const [accusedList] = await ctx.pool.query(
    `SELECT * FROM wh_ticket_accused WHERE ticket_id = ?`,
    [ticket.id]
  );
  for (const acc of accusedList) {
    const accusedText = msgAccused || `A report involving you (${ticket.ticket_number}) was reviewed. Outcome: ${outcome}.`;
    await deliverDmOrQueue(ctx, {
      discordId: acc.discord_id,
      citizenid: acc.citizenid,
      title: `Notice — ${ticket.ticket_number}`,
      embed: notifyEmbed(ctx.settings, {
        title: `⚠️ WEST HAVEN NOTICE — ${ticket.ticket_number}`,
        summary: `Outcome: \`${outcome}\``,
        details: accusedText,
        colorKey: 'gold',
      }),
    });

    // Apply moderation action if outcome is Warning / Kick / Ban
    if (['Warning', 'Kick', 'Ban'].includes(outcome) && ctx.moderation?.apply) {
      const actionMap = { Warning: 'warn', Kick: 'kick', Ban: 'ban' };
      await ctx.moderation.apply(ctx, {
        action: actionMap[outcome],
        targetDiscordId: acc.discord_id,
        targetCitizenId: acc.citizenid,
        staffDiscordId: closedBy,
        reason: msgAccused || `${ticket.ticket_number}: ${outcome}`,
        publicReason: publicReason || msgAccused || `${outcome} issued`,
        ticketNumber: ticket.ticket_number,
        durationMinutes: outcome === 'Ban' ? 1440 : null,
      }).catch((err) => console.error('[Tickets] moderation.apply error:', err.message));
    }
  }

  // Registry posts for approved Business / Gang / Character Death (PK/CK) requests
  if (outcome === 'Resolved') {
    const registryMap = {
      business_registration: { channel: 'business_registry', title: 'REGISTERED BUSINESS' },
      gang_registration: { channel: 'gang_registry', title: 'KNOWN GANG' },
      character_death: { channel: 'obituaries', title: '⚰️ IN MEMORIAM' },
    };
    const reg = registryMap[ticket.type];
    if (reg && ctx.config.channels[reg.channel]) {
      const regCh = await ctx.client.channels.fetch(ctx.config.channels[reg.channel]).catch(() => null);
      if (regCh && regCh.isTextBased()) {
        await regCh.send({
          embeds: [createEmbed(ctx.settings, { title: reg.title, description: `**${ticket.subject}**\n\n${msgReporter}`, colorKey: 'parchment' })],
        }).catch(() => {});
      }
    }
  }

  // 6. Move channel to Closed Telegrams
  if (channel && ctx.config.categories.closed_telegrams) {
    await channel.setParent(ctx.config.categories.closed_telegrams, { lockPermissions: false }).catch(() => {});
    await channel.send({
      embeds: [
        warnEmbed(
          ctx.settings,
          `Telegram ${ticket.ticket_number} Closed`,
          `Outcome: **${outcome}**\nClosed by: <@${closedBy}>\nChannel will be deleted in ${deleteDays} days.`
        ),
      ],
    }).catch(() => {});
  }

  await ctx.logger.log(
    'tickets',
    {
      title: `Telegram Closed — ${ticket.ticket_number}`,
      description: `Outcome: **${outcome}**\nClosed by: <@${closedBy}>`,
      colorKey: 'warning',
    },
    { actorId: closedBy, targetId: ticket.reporter_discord_id, action: 'ticket_close', details: { ticketId: ticket.id, outcome } }
  );
}

async function getTicketByChannel(ctx, channelId) {
  const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE channel_id = ? LIMIT 1', [channelId]);
  return rows[0] || null;
}

async function ensurePanel(ctx) {
  const ch = await ctx.client.channels.fetch(ctx.config.channels.open_ticket).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const msgs = await ch.messages.fetch({ limit: 20 }).catch(() => null);
  const exists = msgs?.some(
    (m) =>
      m.author.id === ctx.client.user.id &&
      m.components.some((row) => row.components.some((c) => c.customId === 'ticket:open_panel'))
  );
  if (exists) return;

  const embed = createEmbed(ctx.settings, {
    title: '📨 WEST HAVEN TELEGRAPH OFFICE',
    description: 'Reach our Marshals privately for support, reports, registrations, or appeals.',
    colorKey: 'parchment',
    fields: [
      {
        name: 'General & Technical',
        value: '• **General Help**\n• **Bug Report**',
        inline: true,
      },
      {
        name: 'Reports & Refunds',
        value: '• **Player Report**\n• **Refund / Compensation**',
        inline: true,
      },
      {
        name: 'Town & Confidential',
        value: '• **Business / Gang / PK-CK**\n• **Ban Appeal / Staff Complaint**',
        inline: false,
      },
    ],
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:open_panel')
      .setLabel('Send a Telegram')
      .setStyle(ButtonStyle.Primary)
  );
  await ch.send({ embeds: [embed], components: [row] });
  console.log('📨 Posted persistent "Send a Telegram" panel.');
}

function startCronJobs(ctx) {
  // Every 5 minutes: SLA pings, waiting reminders/auto-close, and 7-day closed channel deletion
  cron.schedule('*/5 * * * *', async () => {
    if (!ctx.client.isReady()) return;
    try {
      const cfg = ctx.settings.tickets;

      // 1. Unclaimed 15m -> ping online handling staff
      const [unclaimed15] = await ctx.pool.query(
        `SELECT * FROM wh_tickets
         WHERE status = 'Open' AND claimed_by IS NULL AND unclaimed_ping_sent = 0
           AND created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
        [cfg.unclaimedPingMinutes || 15]
      );
      for (const t of unclaimed15) {
        await ctx.pool.query('UPDATE wh_tickets SET unclaimed_ping_sent = 1 WHERE id = ?', [t.id]);
        const ch = await ctx.client.channels.fetch(t.channel_id).catch(() => null);
        if (ch && ch.isTextBased()) {
          const handlingRoles = ctx.settings.ticketTypes[t.type]?.handlingRoles || [];
          const mentions = handlingRoles
            .map((rk) => ctx.config.roles[rk])
            .filter(Boolean)
            .map((id) => `<@&${id}>`)
            .join(' ');
          await ch.send({
            content: mentions || undefined,
            embeds: [warnEmbed(ctx.settings, 'Unclaimed Telegram', `**${t.ticket_number}** has been waiting for over ${cfg.unclaimedPingMinutes} minutes.`)],
          }).catch(() => {});
        }
      }

      // 2. Unclaimed 60m -> ping Admins
      const [unclaimed60] = await ctx.pool.query(
        `SELECT * FROM wh_tickets
         WHERE status = 'Open' AND claimed_by IS NULL AND unclaimed_admin_ping_sent = 0
           AND created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
        [cfg.unclaimedAdminPingMinutes || 60]
      );
      for (const t of unclaimed60) {
        await ctx.pool.query('UPDATE wh_tickets SET unclaimed_admin_ping_sent = 1 WHERE id = ?', [t.id]);
        const ch = await ctx.client.channels.fetch(t.channel_id).catch(() => null);
        if (ch && ch.isTextBased() && ctx.config.roles.admin) {
          await ch.send({
            content: `<@&${ctx.config.roles.admin}>`,
            embeds: [warnEmbed(ctx.settings, 'Telegram Needs Attention', `**${t.ticket_number}** has been unclaimed for over 1 hour.`)],
          }).catch(() => {});
        }
      }

      // 3. Waiting on reporter 24h -> reminder
      const [wait24] = await ctx.pool.query(
        `SELECT * FROM wh_tickets
         WHERE status = 'Waiting on reporter' AND waiting_reminder_sent = 0
           AND last_activity_at <= DATE_SUB(NOW(), INTERVAL ? HOUR)`,
        [cfg.waitingReminderHours || 24]
      );
      for (const t of wait24) {
        await ctx.pool.query('UPDATE wh_tickets SET waiting_reminder_sent = 1 WHERE id = ?', [t.id]);
        const ch = await ctx.client.channels.fetch(t.channel_id).catch(() => null);
        if (ch && ch.isTextBased()) {
          await ch.send({
            content: `<@${t.reporter_discord_id}>`,
            embeds: [infoEmbed(ctx.settings, 'Response Needed', `Please reply to **${t.ticket_number}**. It will auto-close if there is no response within 72 hours.`)],
          }).catch(() => {});
        }
      }

      // 4. Waiting on reporter 72h -> auto-close
      const [wait72] = await ctx.pool.query(
        `SELECT * FROM wh_tickets
         WHERE status = 'Waiting on reporter'
           AND last_activity_at <= DATE_SUB(NOW(), INTERVAL ? HOUR)`,
        [cfg.waitingAutoCloseHours || 72]
      );
      for (const t of wait72) {
        await closeTicketCore(ctx, {
          ticket: t,
          closedBy: ctx.client.user.id,
          outcome: 'No action',
          msgReporter: 'Auto-closed due to no response after 72 hours.',
        });
      }

      // 5. Delete closed channels after 7 days
      const [toDelete] = await ctx.pool.query(
        `SELECT id, channel_id, ticket_number FROM wh_tickets
         WHERE status = 'Closed' AND channel_deleted = 0 AND delete_after <= NOW() AND channel_id IS NOT NULL`
      );
      for (const t of toDelete) {
        const ch = await ctx.client.channels.fetch(t.channel_id).catch(() => null);
        if (ch) await ch.delete(`Closed > ${cfg.closedDeleteDays} days`).catch(() => {});
        await ctx.pool.query('UPDATE wh_tickets SET channel_deleted = 1 WHERE id = ?', [t.id]);
      }
    } catch (err) {
      console.error('[Tickets Cron] Error:', err.message);
    }
  });

  // Weekly staff-chat report (Mondays 09:00)
  cron.schedule('0 9 * * 1', async () => {
    if (!ctx.client.isReady()) return;
    try {
      const [byType] = await ctx.pool.query(
        `SELECT type, COUNT(*) AS cnt FROM wh_tickets
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
         GROUP BY type`
      );
      const [[avgStats]] = await ctx.pool.query(
        `SELECT
           ROUND(AVG(TIMESTAMPDIFF(MINUTE, created_at, claimed_at)), 1) AS avg_claim_min,
           ROUND(AVG(TIMESTAMPDIFF(MINUTE, created_at, closed_at)), 1) AS avg_close_min
         FROM wh_tickets
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`
      );
      const [ratings] = await ctx.pool.query(
        `SELECT staff_id, COUNT(*) AS cnt, ROUND(AVG(rating), 2) AS avg_rating
         FROM wh_ticket_ratings
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) AND staff_id IS NOT NULL
         GROUP BY staff_id`
      );

      const typeLines = byType.map((r) => `• ${r.type}: **${r.cnt}**`).join('\n') || 'None';
      const ratingLines = ratings.map((r) => `• <@${r.staff_id}>: **${r.avg_rating}/5** (${r.cnt})`).join('\n') || 'No ratings';

      const staffChat = await ctx.client.channels.fetch(ctx.config.channels.staff_chat).catch(() => null);
      if (staffChat && staffChat.isTextBased()) {
        await staffChat.send({
          embeds: [
            createEmbed(ctx.settings, {
              title: 'Weekly Telegrams Report',
              colorKey: 'gold',
              fields: [
                { name: 'Tickets by Type (7d)', value: typeLines },
                { name: 'Average Claim Time', value: `${avgStats?.avg_claim_min ?? 'N/A'} min`, inline: true },
                { name: 'Average Close Time', value: `${avgStats?.avg_close_min ?? 'N/A'} min`, inline: true },
                { name: 'Staff Ratings (7d)', value: ratingLines },
              ],
            }),
          ],
        });
      }
    } catch (err) {
      console.error('[Tickets Weekly Cron] Error:', err.message);
    }
  });
}

module.exports = {
  name: 'tickets',
  createTicketCore,
  closeTicketCore,

  async init(ctx) {
    await ensurePanel(ctx);
    startCronJobs(ctx);
  },

  registerRoutes(app, ctx) {
    // Stage 7 in-game /report -> create Player report ticket
    app.post('/api/tickets/ingame-report', async (req, res) => {
      const { discordId, citizenid, subject, description, accused } = req.body || {};
      if (!discordId || !subject || !description) {
        return res.status(400).json({ ok: false, error: 'Missing discordId, subject, or description' });
      }
      const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
      const { ticketNumber, channel } = await createTicketCore(ctx, {
        guild,
        reporterId: String(discordId),
        reporterCitizenId: citizenid || null,
        type: 'player_report',
        subject: String(subject).slice(0, 200),
        description: String(description).slice(0, 2000),
        accusedRaw: accused ? String(accused).slice(0, 128) : null,
      });
      res.json({ ok: true, ticketNumber, channelId: channel.id });
    });

    // Stage 7 in-game /reply -> post into open ticket
    app.post('/api/tickets/ingame-reply', async (req, res) => {
      const { discordId, ticketNumber, message } = req.body || {};
      if (!discordId || !message) {
        return res.status(400).json({ ok: false, error: 'Missing discordId or message' });
      }
      let rows;
      if (ticketNumber) {
        [rows] = await ctx.pool.query(
          `SELECT * FROM wh_tickets WHERE ticket_number = ? AND reporter_discord_id = ? AND status != 'Closed' LIMIT 1`,
          [String(ticketNumber).toUpperCase(), String(discordId)]
        );
      } else {
        [rows] = await ctx.pool.query(
          `SELECT * FROM wh_tickets WHERE reporter_discord_id = ? AND status != 'Closed' ORDER BY id DESC LIMIT 1`,
          [String(discordId)]
        );
      }
      const ticket = rows[0];
      if (!ticket) {
        return res.status(404).json({ ok: false, error: 'No matching open ticket found' });
      }
      const ch = await ctx.client.channels.fetch(ticket.channel_id).catch(() => null);
      if (ch && ch.isTextBased()) {
        await ch.send(`**[In-Game Reply from <@${discordId}>]:** ${String(message).slice(0, 1800)}`);
      }
      await ctx.pool.query(`UPDATE wh_tickets SET last_activity_at = NOW() WHERE id = ?`, [ticket.id]);
      res.json({ ok: true, ticketNumber: ticket.ticket_number });
    });

    // Stage 7 pending notifications on login
    app.get('/api/tickets/pending-notifications/:discordId', async (req, res) => {
      const discordId = String(req.params.discordId);
      const [rows] = await ctx.pool.query(
        `SELECT id, title, message, created_at FROM wh_pending_notifications
         WHERE discord_id = ? AND delivered = 0 ORDER BY id ASC`,
        [discordId]
      );
      if (rows.length > 0) {
        const ids = rows.map((r) => r.id);
        await ctx.pool.query(
          `UPDATE wh_pending_notifications SET delivered = 1, delivered_at = NOW() WHERE id IN (?)`,
          [ids]
        );
      }
      res.json({ ok: true, notifications: rows });
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('mytickets')
        .setDescription('View your own submitted telegrams and outcomes'),
      async execute(interaction, ctx) {
        const [rows] = await ctx.pool.query(
          `SELECT ticket_number, type, status, subject, outcome, message_to_reporter, updated_at
           FROM wh_tickets WHERE reporter_discord_id = ? ORDER BY id DESC LIMIT 15`,
          [interaction.user.id]
        );
        if (rows.length === 0) {
          return interaction.reply({
            embeds: [infoEmbed(ctx.settings, 'Your Telegrams', 'You have not opened any telegrams yet.')],
            flags: MessageFlags.Ephemeral,
          });
        }
        const lines = rows.map((r) => {
          let line = `**${r.ticket_number}** (${r.type}) — \`${r.status}\` | Updated <t:${Math.floor(new Date(r.updated_at).getTime() / 1000)}:R>\nSubject: ${r.subject}`;
          if (r.outcome) line += `\nOutcome: **${r.outcome}**`;
          if (r.message_to_reporter) line += `\nMessage: ${r.message_to_reporter}`;
          return line;
        });
        return interaction.reply({
          embeds: [createEmbed(ctx.settings, { title: 'Your Telegrams', description: lines.join('\n\n').slice(0, 4000), colorKey: 'info' })],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('ticket')
        .setDescription('Ticket utilities and lookups')
        .addSubcommand((s) =>
          s
            .setName('add-evidence')
            .setDescription('Add evidence or details to your open ticket')
            .addStringOption((o) => o.setName('details').setDescription('Evidence details or links').setRequired(true))
            .addAttachmentOption((o) => o.setName('file').setDescription('Optional evidence file'))
        )
        .addSubcommand((s) =>
          s
            .setName('view')
            .setDescription('Staff: view a ticket transcript')
            .addStringOption((o) => o.setName('number').setDescription('Ticket number (e.g. WH-0001)').setRequired(true))
        )
        .addSubcommand((s) =>
          s
            .setName('search')
            .setDescription('Staff: search tickets by user or citizenid')
            .addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        ),
      async execute(interaction, ctx) {
        const sub = interaction.options.getSubcommand();
        if (sub === 'add-evidence') {
          const ticket = await getTicketByChannel(ctx, interaction.channelId);
          if (!ticket || ticket.status === 'Closed' || ticket.reporter_discord_id !== interaction.user.id) {
            return interaction.reply({
              embeds: [errorEmbed(ctx.settings, 'Not Allowed', 'You can only run this inside your own open telegram.')],
              flags: MessageFlags.Ephemeral,
            });
          }
          const details = interaction.options.getString('details', true);
          const file = interaction.options.getAttachment('file');
          await interaction.reply({
            embeds: [infoEmbed(ctx.settings, 'Evidence Added', `${details}${file ? `\nAttachment: ${file.url}` : ''}`)],
          });
          await ctx.pool.query('UPDATE wh_tickets SET last_activity_at = NOW() WHERE id = ?', [ticket.id]);
          return;
        }

        if (!ctx.perms.isStaff(interaction.member)) {
          return interaction.reply({
            embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Staff only.')],
            flags: MessageFlags.Ephemeral,
          });
        }

        if (sub === 'view') {
          const num = interaction.options.getString('number', true).toUpperCase();
          const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE ticket_number = ? LIMIT 1', [num]);
          const ticket = rows[0];
          if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
            return interaction.reply({
              embeds: [errorEmbed(ctx.settings, 'Not Found or Restricted', 'Ticket not found or you lack access to this ticket type.')],
              flags: MessageFlags.Ephemeral,
            });
          }
          if (!ticket.transcript_html) {
            return interaction.reply({
              embeds: [infoEmbed(ctx.settings, num, `Status: **${ticket.status}** (Transcript is generated on close).`)],
              flags: MessageFlags.Ephemeral,
            });
          }
          const att = new AttachmentBuilder(Buffer.from(ticket.transcript_html, 'utf8'), { name: `${num}.html` });
          return interaction.reply({ files: [att], flags: MessageFlags.Ephemeral });
        }

        if (sub === 'search') {
          const raw = interaction.options.getString('target', true).trim();
          const discordId = extractDiscordId(raw);
          const [rows] = await ctx.pool.query(
            `SELECT DISTINCT t.ticket_number, t.type, t.status, t.reporter_discord_id, t.subject
             FROM wh_tickets t
             LEFT JOIN wh_ticket_accused a ON a.ticket_id = t.id
             WHERE t.reporter_discord_id = ? OR t.reporter_citizenid = ? OR a.discord_id = ? OR a.citizenid = ?
             ORDER BY t.id DESC LIMIT 20`,
            [discordId || raw, raw, discordId || raw, raw]
          );
          const visible = [];
          for (const r of rows) {
            if (await canAccessTicketAsStaff(interaction.member, r, ctx)) visible.push(r);
          }
          if (visible.length === 0) {
            return interaction.reply({
              embeds: [infoEmbed(ctx.settings, 'Ticket Search', 'No matching accessible tickets found.')],
              flags: MessageFlags.Ephemeral,
            });
          }
          const desc = visible.map((r) => `**${r.ticket_number}** (${r.type}) — \`${r.status}\` | Reporter: <@${r.reporter_discord_id}> — ${r.subject}`).join('\n');
          return interaction.reply({
            embeds: [createEmbed(ctx.settings, { title: 'Ticket Search Results', description: desc.slice(0, 4000), colorKey: 'info' })],
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },

    {
      data: new SlashCommandBuilder().setName('claim').setDescription('Staff: claim the current ticket'),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'You cannot claim this ticket.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_tickets SET claimed_by = ?, claimed_at = NOW() WHERE id = ?', [interaction.user.id, ticket.id]);
        if (ticket.status === 'Open') await recordStatusChange(ctx, ticket, interaction.user.id, 'Claimed');
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Ticket Claimed', `Claimed by <@${interaction.user.id}>.`)] });
      },
    },

    {
      data: new SlashCommandBuilder().setName('unclaim').setDescription('Staff: unclaim the current ticket'),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'You cannot unclaim this ticket.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_tickets SET claimed_by = NULL WHERE id = ?', [ticket.id]);
        if (ticket.status === 'Claimed') await recordStatusChange(ctx, ticket, interaction.user.id, 'Open', 'Unclaimed');
        return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'Ticket Unclaimed', 'Ticket is now unclaimed.')] });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('transfer')
        .setDescription('Staff: transfer ticket claim to another staff member')
        .addUserOption((o) => o.setName('staff').setDescription('Target staff member').setRequired(true)),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const target = interaction.options.getMember('staff');
        if (!target || !(await canAccessTicketAsStaff(target, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Invalid Target', 'That user cannot handle this ticket type.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_tickets SET claimed_by = ? WHERE id = ?', [target.id, ticket.id]);
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Ticket Transferred', `Transferred to <@${target.id}>.`)] });
      },
    },

    {
      data: new SlashCommandBuilder().setName('escalate').setDescription('Staff: escalate ticket to Admins/Head Admins'),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_tickets SET escalated = 1 WHERE id = ?', [ticket.id]);
        for (const rk of ['support', 'moderator', 'developer']) {
          if (ctx.config.roles[rk]) {
            await interaction.channel.permissionOverwrites.delete(ctx.config.roles[rk], 'Escalated to Admin+').catch(() => {});
          }
        }
        await recordStatusChange(ctx, ticket, interaction.user.id, 'Escalated');
        return interaction.reply({ embeds: [warnEmbed(ctx.settings, 'Ticket Escalated', 'Escalated to Admin+.')] });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('status')
        .setDescription('Staff: update ticket status')
        .addStringOption((o) =>
          o
            .setName('value')
            .setDescription('New status')
            .setRequired(true)
            .addChoices(
              { name: 'Open', value: 'Open' },
              { name: 'Claimed', value: 'Claimed' },
              { name: 'Waiting on reporter', value: 'Waiting on reporter' },
              { name: 'On hold', value: 'On hold' },
              { name: 'Resolved', value: 'Resolved' }
            )
        ),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const status = interaction.options.getString('value', true);
        await recordStatusChange(ctx, ticket, interaction.user.id, status);
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Status Updated', `Set to **${status}**.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('accused')
        .setDescription('Staff: manage accused players on this ticket')
        .addSubcommand((s) =>
          s.setName('add').setDescription('Add an accused player').addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        )
        .addSubcommand((s) =>
          s.setName('remove').setDescription('Remove an accused player').addStringOption((o) => o.setName('target').setDescription('@user, Discord ID, or citizenid').setRequired(true))
        ),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const sub = interaction.options.getSubcommand();
        const raw = interaction.options.getString('target', true).trim();
        const did = extractDiscordId(raw);
        if (sub === 'add') {
          await ctx.pool.query(
            `INSERT INTO wh_ticket_accused (ticket_id, discord_id, citizenid, identifier_raw, added_by) VALUES (?, ?, ?, ?, ?)`,
            [ticket.id, did, did ? null : raw, raw, interaction.user.id]
          );
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Accused Added', `Added \`${raw}\`.`)], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query(
          `DELETE FROM wh_ticket_accused WHERE ticket_id = ? AND (discord_id = ? OR citizenid = ? OR identifier_raw = ?)`,
          [ticket.id, did || '', raw, raw]
        );
        return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'Accused Removed', `Removed \`${raw}\`.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('note')
        .setDescription('Staff: add a private staff-only note (DB only)')
        .addStringOption((o) => o.setName('text').setDescription('Private note').setRequired(true)),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const text = interaction.options.getString('text', true);
        await ctx.pool.query(`INSERT INTO wh_ticket_notes (ticket_id, staff_id, note) VALUES (?, ?, ?)`, [ticket.id, interaction.user.id, text]);
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Staff Note Saved', 'Saved privately to database.')], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('add')
        .setDescription('Staff: add a member or witness to this ticket')
        .addUserOption((o) => o.setName('member').setDescription('Member to add').setRequired(true)),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const target = interaction.options.getMember('member');
        if (!target) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Not Found', 'Member not found.')], flags: MessageFlags.Ephemeral });
        const targetIsStaff = ctx.perms.isStaff(target);
        if (!targetIsStaff && !ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Admin Required', 'Adding a non-staff witness requires Admin+.')], flags: MessageFlags.Ephemeral });
        }
        await interaction.channel.permissionOverwrites.edit(target.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
        await ctx.pool.query(
          `INSERT INTO wh_ticket_participants (ticket_id, discord_id, role_type, added_by, active)
           VALUES (?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE active = 1, removed_at = NULL`,
          [ticket.id, target.id, targetIsStaff ? 'staff' : 'witness', interaction.user.id]
        );
        await ctx.logger.log('tickets', { title: `Member Added to ${ticket.ticket_number}`, description: `<@${target.id}> added by <@${interaction.user.id}> (${targetIsStaff ? 'staff' : 'witness'}).`, colorKey: 'info' }, { actorId: interaction.user.id, targetId: target.id, action: 'ticket_add_member' });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Member Added', `Added <@${target.id}> to this telegram.`)] });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('remove')
        .setDescription('Staff: remove a member from this ticket')
        .addUserOption((o) => o.setName('member').setDescription('Member to remove').setRequired(true)),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not permitted.')], flags: MessageFlags.Ephemeral });
        }
        const target = interaction.options.getUser('member', true);
        await interaction.channel.permissionOverwrites.delete(target.id).catch(() => {});
        await ctx.pool.query(`UPDATE wh_ticket_participants SET active = 0, removed_at = NOW() WHERE ticket_id = ? AND discord_id = ?`, [ticket.id, target.id]);
        return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'Member Removed', `Removed <@${target.id}>.`)] });
      },
    },

    {
      data: new SlashCommandBuilder().setName('close').setDescription('Staff: close the current ticket with an outcome'),
      async execute(interaction, ctx) {
        const ticket = await getTicketByChannel(ctx, interaction.channelId);
        if (!ticket || ticket.status === 'Closed' || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Not an open ticket you can close.')], flags: MessageFlags.Ephemeral });
        }
        const modal = new ModalBuilder()
          .setCustomId(`ticket:close_modal:${ticket.id}`)
          .setTitle(`Close ${ticket.ticket_number}`)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('outcome').setLabel('Outcome (Resolved/No action/Warning/Kick/Ban/Compensated)').setStyle(TextInputStyle.Short).setValue('Resolved').setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('msg_reporter').setLabel('Message to reporter').setStyle(TextInputStyle.Paragraph).setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('msg_accused').setLabel('Message to accused (optional)').setStyle(TextInputStyle.Paragraph).setRequired(false)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('public_reason').setLabel('Public reason for Wall of Shame (optional)').setStyle(TextInputStyle.Short).setRequired(false)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('reopen')
        .setDescription('Admin+: reopen a closed ticket within 7 days')
        .addStringOption((o) => o.setName('number').setDescription('Ticket number (e.g. WH-0042)').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const num = interaction.options.getString('number', true).toUpperCase();
        const [rows] = await ctx.pool.query(
          `SELECT * FROM wh_tickets WHERE ticket_number = ? AND status = 'Closed' AND channel_deleted = 0 AND closed_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
          [num, ctx.settings.tickets.reopenDays || 7]
        );
        const ticket = rows[0];
        if (!ticket) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Cannot Reopen', 'Ticket not found, not closed, or past 7 days.')], flags: MessageFlags.Ephemeral });
        }
        const ch = await ctx.client.channels.fetch(ticket.channel_id).catch(() => null);
        if (ch) {
          const openCat = await getOpenCategory(interaction.guild, ctx);
          if (openCat) await ch.setParent(openCat.id, { lockPermissions: false }).catch(() => {});
          await ch.permissionOverwrites.edit(ticket.reporter_discord_id, { ViewChannel: true, SendMessages: true, AttachFiles: true, ReadMessageHistory: true }).catch(() => {});
        }
        await ctx.pool.query(`UPDATE wh_tickets SET delete_after = NULL WHERE id = ?`, [ticket.id]);
        await ctx.pool.query(`UPDATE wh_ticket_participants SET active = 1, removed_at = NULL WHERE ticket_id = ? AND role_type = 'reporter'`, [ticket.id]);
        await recordStatusChange(ctx, ticket, interaction.user.id, 'Open', 'Reopened by Admin');
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Reopened', `Reopened **${num}** and restored reporter access.`)] });
      },
    },
  ],

  buttons: [
    {
      customId: 'ticket:open_panel',
      async execute(interaction, ctx) {
        if (ctx.perms.hasRole(interaction.member, 'no_telegrams')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Blocked', 'You have the **No Telegrams** role and cannot open tickets.')], flags: MessageFlags.Ephemeral });
        }
        const [[{ openCnt }]] = await ctx.pool.query(
          `SELECT COUNT(*) AS openCnt FROM wh_tickets WHERE reporter_discord_id = ? AND status != 'Closed'`,
          [interaction.user.id]
        );
        if (openCnt >= (ctx.settings.tickets.maxOpenPerUser || 2)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Limit Reached', `You already have ${openCnt} open telegrams.`)], flags: MessageFlags.Ephemeral });
        }
        const [recent] = await ctx.pool.query(
          `SELECT created_at FROM wh_tickets WHERE reporter_discord_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE) ORDER BY id DESC LIMIT 1`,
          [interaction.user.id, ctx.settings.tickets.cooldownMinutes || 5]
        );
        if (recent.length > 0) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Cooldown Active', 'Please wait 5 minutes between opening telegrams.')], flags: MessageFlags.Ephemeral });
        }

        const options = Object.entries(ctx.settings.ticketTypes).map(([value, spec]) => ({
          label: spec.label,
          value,
        }));
        const menu = new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('ticket:select_type').setPlaceholder('Select telegram type...').addOptions(options)
        );
        return interaction.reply({
          embeds: [infoEmbed(ctx.settings, 'Select Telegram Type', 'Choose the category that best fits your request:')],
          components: [menu],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      prefix: 'ticket:claim:',
      async execute(interaction, ctx) {
        const ticketId = Number(interaction.customId.split(':')[2]);
        const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE id = ?', [ticketId]);
        const ticket = rows[0];
        if (!ticket || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Only handling staff can claim this ticket.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query('UPDATE wh_tickets SET claimed_by = ?, claimed_at = NOW() WHERE id = ?', [interaction.user.id, ticket.id]);
        if (ticket.status === 'Open') await recordStatusChange(ctx, ticket, interaction.user.id, 'Claimed');
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'Claimed', `Claimed by <@${interaction.user.id}>.`)] });
      },
    },

    {
      prefix: 'ticket:close:',
      async execute(interaction, ctx) {
        const ticketId = Number(interaction.customId.split(':')[2]);
        const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE id = ?', [ticketId]);
        const ticket = rows[0];
        if (!ticket || ticket.status === 'Closed' || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Only handling staff can close this ticket.')], flags: MessageFlags.Ephemeral });
        }
        const modal = new ModalBuilder()
          .setCustomId(`ticket:close_modal:${ticket.id}`)
          .setTitle(`Close ${ticket.ticket_number}`)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('outcome').setLabel('Outcome (Resolved/No action/Warning/Kick/Ban/Compensated)').setStyle(TextInputStyle.Short).setValue('Resolved').setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('msg_reporter').setLabel('Message to reporter').setStyle(TextInputStyle.Paragraph).setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('msg_accused').setLabel('Message to accused (optional)').setStyle(TextInputStyle.Paragraph).setRequired(false)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('public_reason').setLabel('Public reason for Wall of Shame (optional)').setStyle(TextInputStyle.Short).setRequired(false)
            )
          );
        return interaction.showModal(modal);
      },
    },

    {
      prefix: 'ticket:rate:',
      async execute(interaction, ctx) {
        const [, , ticketIdStr, scoreStr] = interaction.customId.split(':');
        const ticketId = Number(ticketIdStr);
        const rating = Number(scoreStr);
        const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE id = ?', [ticketId]);
        const ticket = rows[0];
        if (!ticket || ticket.reporter_discord_id !== interaction.user.id) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Not Allowed', 'You cannot rate this ticket.')], flags: MessageFlags.Ephemeral });
        }
        await ctx.pool.query(
          `INSERT INTO wh_ticket_ratings (ticket_id, reporter_id, staff_id, rating)
           VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rating = VALUES(rating)`,
          [ticketId, interaction.user.id, ticket.claimed_by || ticket.closed_by, rating]
        );
        return interaction.update({
          embeds: [successEmbed(ctx.settings, 'Thank You', `Recorded your **${rating}/5** rating for **${ticket.ticket_number}**.`)],
          components: [],
        });
      },
    },
  ],

  selectMenus: [
    {
      customId: 'ticket:select_type',
      async execute(interaction, ctx) {
        const type = interaction.values[0];
        const spec = ctx.settings.ticketTypes[type];
        if (!spec) return;

        const modal = new ModalBuilder()
          .setCustomId(`ticket:create_modal:${type}`)
          .setTitle(`New ${spec.label}`.slice(0, 45))
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('subject').setLabel('Subject').setStyle(TextInputStyle.Short).setMaxLength(150).setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('description').setLabel('Description').setStyle(TextInputStyle.Paragraph).setMaxLength(1500).setRequired(true)
            )
          );

        if (type === 'player_report' || type === 'staff_complaint') {
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('accused')
                .setLabel(type === 'staff_complaint' ? 'Accused Staff (@ or Discord ID)' : 'Accused Player (Name / ID)')
                .setStyle(TextInputStyle.Short)
                .setRequired(type === 'player_report')
            )
          );
        }
        return interaction.showModal(modal);
      },
    },
  ],

  modals: [
    {
      prefix: 'ticket:create_modal:',
      async execute(interaction, ctx) {
        const type = interaction.customId.split(':')[2];
        const subject = interaction.fields.getTextInputValue('subject').trim();
        const description = interaction.fields.getTextInputValue('description').trim();
        let accused = null;
        try {
          accused = interaction.fields.getTextInputValue('accused').trim() || null;
        } catch {
          accused = null;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const { ticketNumber, channel } = await createTicketCore(ctx, {
          guild: interaction.guild,
          reporterId: interaction.user.id,
          type,
          subject,
          description,
          accusedRaw: accused,
        });

        return interaction.editReply({
          embeds: [successEmbed(ctx.settings, `Telegram ${ticketNumber} Sent`, `Your private telegram has been opened in <#${channel.id}>.`)],
        });
      },
    },

    {
      prefix: 'ticket:close_modal:',
      async execute(interaction, ctx) {
        const ticketId = Number(interaction.customId.split(':')[2]);
        const [rows] = await ctx.pool.query('SELECT * FROM wh_tickets WHERE id = ?', [ticketId]);
        const ticket = rows[0];
        if (!ticket || ticket.status === 'Closed' || !(await canAccessTicketAsStaff(interaction.member, ticket, ctx))) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'Access Denied', 'Cannot close this ticket.')], flags: MessageFlags.Ephemeral });
        }

        const rawOutcome = interaction.fields.getTextInputValue('outcome').trim();
        const validOutcome =
          ctx.settings.tickets.outcomes.find((o) => o.toLowerCase() === rawOutcome.toLowerCase()) || 'Resolved';
        const msgReporter = interaction.fields.getTextInputValue('msg_reporter').trim();
        const msgAccused = interaction.fields.getTextInputValue('msg_accused').trim() || null;
        let publicReason = null;
        try { publicReason = interaction.fields.getTextInputValue('public_reason').trim() || null; } catch {}

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await closeTicketCore(ctx, {
          ticket,
          closedBy: interaction.user.id,
          outcome: validOutcome,
          msgReporter,
          msgAccused,
          publicReason,
        });

        return interaction.editReply({
          embeds: [successEmbed(ctx.settings, `Closed ${ticket.ticket_number}`, `Outcome: **${validOutcome}**. Transcript saved and DMs sent.`)],
        });
      },
    },
  ],

  events: [
    {
      event: Events.MessageCreate,
      async execute(message, ctx) {
        if (message.author.bot || message.guildId !== ctx.config.guildId) return;
        const ticket = await getTicketByChannel(ctx, message.channelId);
        if (!ticket || ticket.status === 'Closed') return;

        const isStaff = message.member ? ctx.perms.isStaff(message.member) : false;
        const attachments = message.attachments.size > 0 ? message.attachments.map((a) => a.url) : null;

        await ctx.pool.query(
          `INSERT INTO wh_ticket_messages (ticket_id, author_id, author_tag, content, attachments, is_staff)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [ticket.id, message.author.id, message.author.tag, message.content || '', attachments ? JSON.stringify(attachments) : null, isStaff ? 1 : 0]
        );
        await ctx.pool.query(`UPDATE wh_tickets SET last_activity_at = NOW(), waiting_reminder_sent = 0 WHERE id = ?`, [ticket.id]);
      },
    },
  ],
};
