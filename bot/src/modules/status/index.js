/**
 * ============================================================================
 * Stage 6 — Server Status, Performance, Alerts & Restart Warnings
 * ============================================================================
 * - 1-min FXServer /info.json & /players.json poll -> edit 🚂-server-status
 * - 5-min rename of "Players: X/64" voice channel
 * - 5-min VPS CPU/RAM/Disk -> server_performance + daily peak summary
 * - @Admin alerts in server_alerts (3x unreachable, crash recovery, CPU/RAM >90%, disk <10GB, backup fail)
 * - Restart warnings in 📯-town-crier at 30/15/5/1 min before txAdmin schedule
 * - POST /api/backup/report for Windows Task Scheduler backup script
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const os = require('os');
const cron = require('node-cron');
const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');

let statusMessageId = null;
let lastKnownOnline = null;
let onlineSince = null;
let consecutiveFailures = 0;
let currentPlayers = 0;
let dailyPeakPlayers = 0;
let lastRenamedCount = -1;
let prevCpuInfo = null;
let highResourceStreak = 0;
const sentRestartWarnings = new Set();

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    for (const type of Object.keys(c.times)) {
      total += c.times[type];
    }
    idle += c.times.idle;
  }

  if (!prevCpuInfo) {
    prevCpuInfo = { idle, total };
    return 0;
  }

  const idleDiff = idle - prevCpuInfo.idle;
  const totalDiff = total - prevCpuInfo.total;
  prevCpuInfo = { idle, total };
  if (totalDiff <= 0) return 0;
  return Math.round((1 - idleDiff / totalDiff) * 100);
}

function getSystemStats() {
  const cpuPct = sampleCpuPercent();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPct = Math.round(((totalMem - freeMem) / totalMem) * 100);

  let diskFreeGb = null;
  try {
    const stat = fs.statfsSync(process.cwd());
    diskFreeGb = Number(((stat.bavail * stat.bsize) / (1024 ** 3)).toFixed(1));
  } catch {
    diskFreeGb = null;
  }

  return { cpuPct, ramPct, diskFreeGb };
}

function getNextRestartInfo(scheduleIST = []) {
  if (!Array.isArray(scheduleIST) || scheduleIST.length === 0) {
    return { label: 'Not scheduled', minutesUntil: null, targetKey: null };
  }
  const nowIstStr = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false, hour: '2-digit', minute: '2-digit' });
  const [curH, curM] = nowIstStr.split(':').map(Number);
  const nowMins = curH * 60 + curM;
  let bestDiff = Infinity;
  let bestTime = scheduleIST[0];

  for (const t of scheduleIST) {
    const [hh, mm] = String(t).split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
    let diff = hh * 60 + mm - nowMins;
    if (diff <= 0) diff += 1440;
    if (diff < bestDiff) {
      bestDiff = diff;
      bestTime = t;
    }
  }

  const hrs = Math.floor(bestDiff / 60);
  const mins = bestDiff % 60;
  return {
    label: `${bestTime} IST (in ${hrs}h ${mins}m)`,
    minutesUntil: bestDiff,
    targetKey: `${new Date().toISOString().slice(0, 10)}-${bestTime}`,
  };
}

async function sendAdminAlert(ctx, title, description) {
  const alertCh = await ctx.client.channels.fetch(ctx.config.channels.server_alerts).catch(() => null);
  if (!alertCh || !alertCh.isTextBased()) return;
  const adminPing = ctx.config.roles.admin ? `<@&${ctx.config.roles.admin}>` : '@Admin';
  await alertCh
    .send({
      content: adminPing,
      embeds: [errorEmbed(ctx.settings, title, description)],
    })
    .catch(() => {});
}

async function pollServerStatus(ctx) {
  const baseUrl = (process.env.FXSERVER_URL || '').replace(/\/+$/, '');
  const maxPlayers = ctx.settings.maxPlayers || 64;
  const connectInfo = process.env.FXSERVER_CONNECT || 'See #how-to-join';

  let online = false;
  let playersCount = 0;

  if (baseUrl) {
    try {
      const [infoRes, playersRes] = await Promise.all([
        fetch(`${baseUrl}/info.json`, { signal: AbortSignal.timeout(4000) }),
        fetch(`${baseUrl}/players.json`, { signal: AbortSignal.timeout(4000) }),
      ]);
      if (infoRes.ok && playersRes.ok) {
        const players = await playersRes.json();
        playersCount = Array.isArray(players) ? players.length : 0;
        online = true;
      }
    } catch {
      online = false;
    }
  }

  currentPlayers = playersCount;
  if (online && playersCount > dailyPeakPlayers) {
    dailyPeakPlayers = playersCount;
  }

  // Crash / unreachable detection + Server Status Pings when online
  if (online) {
    if (lastKnownOnline === false) {
      if (consecutiveFailures >= (ctx.settings.status?.unreachableAlertThreshold || 3)) {
        await sendAdminAlert(
          ctx,
          'SERVER RECOVERED AFTER OUTAGE',
          `West Haven FXServer is back online after ${consecutiveFailures} failed checks.`
        );
      }
      if (ctx.config.roles.ping_status) {
        const crier = await ctx.client.channels.fetch(ctx.config.channels.announcements).catch(() => null);
        if (crier && crier.isTextBased()) {
          await crier.send({
            content: `<@&${ctx.config.roles.ping_status}>`,
            embeds: [successEmbed(ctx.settings, '🚂 WEST HAVEN STATION IS OPEN', 'The server is back online and accepting settlers!')],
          }).catch(() => {});
        }
      }
    }
    if (!onlineSince) onlineSince = Date.now();
    consecutiveFailures = 0;
    lastKnownOnline = true;
  } else {
    onlineSince = null;
    consecutiveFailures++;
    if (consecutiveFailures === (ctx.settings.status?.unreachableAlertThreshold || 3)) {
      await sendAdminAlert(
        ctx,
        'Server Unreachable',
        `FXServer (${baseUrl || 'FXSERVER_URL not set'}) failed ${consecutiveFailures} consecutive health checks.`
      );
    }
    lastKnownOnline = false;
  }

  // Update live status embed in 🚂-server-status
  const statusCh = await ctx.client.channels.fetch(ctx.config.channels.server_status).catch(() => null);
  if (statusCh && statusCh.isTextBased()) {
    const uptimeText = onlineSince
      ? `<t:${Math.floor(onlineSince / 1000)}:R>`
      : 'Offline';
    const nextRestart = getNextRestartInfo(ctx.settings.restarts?.scheduleIST || ctx.settings.restarts?.schedule24h);

    const embed = createEmbed(ctx.settings, {
      title: '🚂 WEST HAVEN STATION',
      description: online
        ? 'The frontier railway is open and accepting settlers.'
        : 'The station is currently closed for maintenance or restart.',
      colorKey: online ? 'sage' : 'blood_red',
      imageType: 'station',
      fields: [
        { name: 'Station Status', value: online ? '🟢 Open' : '🔴 Closed', inline: true },
        { name: 'Players Online', value: `**${playersCount} / ${maxPlayers}**`, inline: true },
        { name: 'Online Since', value: uptimeText, inline: true },
        { name: 'Next Restart', value: nextRestart.label, inline: true },
        { name: 'F8 Direct Connect', value: `\`\`\`\n${connectInfo}\n\`\`\``, inline: false },
      ],
    });

    if (!statusMessageId) {
      const recent = await statusCh.messages.fetch({ limit: 10 }).catch(() => null);
      const existing = recent?.find((m) => m.author.id === ctx.client.user.id);
      if (existing) statusMessageId = existing.id;
    }

    if (statusMessageId) {
      const msg = await statusCh.messages.fetch(statusMessageId).catch(() => null);
      if (msg) {
        await msg.edit({ embeds: [embed] }).catch(() => {});
      } else {
        const sent = await statusCh.send({ embeds: [embed] }).catch(() => null);
        if (sent) statusMessageId = sent.id;
      }
    } else {
      const sent = await statusCh.send({ embeds: [embed] }).catch(() => null);
      if (sent) statusMessageId = sent.id;
    }
  }

  // Restart warnings in 📯-town-crier
  const restartInfo = getNextRestartInfo(ctx.settings.restarts?.scheduleIST || ctx.settings.restarts?.schedule24h);
  const warnMins = ctx.settings.restarts?.warnMinutes || [30, 15, 5, 1];
  if (restartInfo.minutesUntil !== null && warnMins.includes(restartInfo.minutesUntil)) {
    const dedupKey = `${restartInfo.targetKey}:${restartInfo.minutesUntil}`;
    if (!sentRestartWarnings.has(dedupKey)) {
      sentRestartWarnings.add(dedupKey);
      const crier = await ctx.client.channels.fetch(ctx.config.channels.announcements).catch(() => null);
      if (crier && crier.isTextBased()) {
        const unit = restartInfo.minutesUntil === 1 ? 'minute' : 'minutes';
        const ping =
          [30, 5].includes(restartInfo.minutesUntil) && ctx.config.roles.ping_announcements
            ? `<@&${ctx.config.roles.ping_announcements}>`
            : undefined;
        await crier
          .send({
            content: ping,
            embeds: [
              warnEmbed(
                ctx.settings,
                'TRAIN DEPARTURE NOTICE',
                `🚂 The train leaves in ${restartInfo.minutesUntil} ${unit} (server restart).`
              ),
            ],
          })
          .catch(() => {});
      }
    }
  }
}

module.exports = {
  name: 'status',

  registerRoutes(app, ctx) {
    app.post('/api/backup/report', async (req, res) => {
      const { success, filename, sizeMb, error } = req.body || {};
      if (success) {
        const perfCh = await ctx.client.channels.fetch(ctx.config.channels.server_performance).catch(() => null);
        if (perfCh && perfCh.isTextBased()) {
          await perfCh
            .send({
              embeds: [
                successEmbed(
                  ctx.settings,
                  'Database Backup Complete',
                  `File: \`${filename || 'backup.sql.gz'}\` (${sizeMb ?? '?'} MB)`
                ),
              ],
            })
            .catch(() => {});
        }
      } else {
        await sendAdminAlert(
          ctx,
          'Database Backup Failed',
          `Backup script reported an error:\n\`\`\`\n${error || 'Unknown error'}\n\`\`\``
        );
      }
      res.json({ ok: true });
    });

    // txAdmin ad-hoc restart & shutdown events
    app.post('/api/status/txadmin-restart', async (req, res) => {
      const { type, secondsRemaining, message } = req.body || {};
      const crier = await ctx.client.channels.fetch(ctx.config.channels.announcements).catch(() => null);
      if (crier && crier.isTextBased()) {
        const ping = ctx.config.roles.ping_announcements ? `<@&${ctx.config.roles.ping_announcements}>` : undefined;
        if (type === 'shutdown') {
          await crier.send({
            content: ping,
            embeds: [warnEmbed(ctx.settings, '🚂 TRAIN AT THE STATION', `The server is restarting now.${message ? `\n${message}` : ''}`)],
          }).catch(() => {});
        } else {
          const mins = Math.max(1, Math.round((Number(secondsRemaining) || 60) / 60));
          await crier.send({
            content: ping,
            embeds: [warnEmbed(ctx.settings, 'TRAIN DEPARTURE NOTICE', `🚂 The train leaves in ${mins} minute(s) (server restart).`)],
          }).catch(() => {});
        }
      }
      res.json({ ok: true });
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder().setName('online').setDescription('Staff: view currently connected in-game players'),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        }
        const baseUrl = (process.env.FXSERVER_URL || '').replace(/\/+$/, '');
        if (!baseUrl) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT CONFIGURED', 'FXSERVER_URL is not set.')], flags: MessageFlags.Ephemeral });
        }
        try {
          const res = await fetch(`${baseUrl}/players.json`, { signal: AbortSignal.timeout(4000) });
          const list = res.ok ? await res.json() : [];
          const lines = list.map((p) => `• **[${p.id}]** ${p.name} (${p.ping}ms)`).join('\n') || 'No players online.';
          return interaction.reply({
            embeds: [createEmbed(ctx.settings, { title: `🚂 ONLINE PLAYERS (${list.length}/${ctx.settings.maxPlayers || 64})`, description: lines.slice(0, 4000), colorKey: 'sage' })],
            flags: MessageFlags.Ephemeral,
          });
        } catch {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'UNREACHABLE', 'FXServer is currently offline or unreachable.')], flags: MessageFlags.Ephemeral });
        }
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('announce')
        .setDescription('Staff: post an announcement to #town-crier')
        .addStringOption((o) => o.setName('title').setDescription('Headline').setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('Announcement text').setRequired(true))
        .addBooleanOption((o) => o.setName('ping').setDescription('Ping @Town Crier Pings')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const title = interaction.options.getString('title', true);
        const msg = interaction.options.getString('message', true);
        const doPing = interaction.options.getBoolean('ping') || false;
        const ch = await ctx.client.channels.fetch(ctx.config.channels.announcements).catch(() => null);
        if (!ch || !ch.isTextBased()) return;
        await ch.send({
          content: doPing && ctx.config.roles.ping_announcements ? `<@&${ctx.config.roles.ping_announcements}>` : undefined,
          embeds: [createEmbed(ctx.settings, { title: `📯 ${title.toUpperCase()}`, description: msg, colorKey: 'gold' })],
        });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'ANNOUNCED', `Posted to <#${ch.id}>.`)], flags: MessageFlags.Ephemeral });
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('changelog')
        .setDescription('Staff / Dev: post an update to #gazette')
        .addStringOption((o) => o.setName('version').setDescription('Update title / version').setRequired(true))
        .addStringOption((o) => o.setName('changes').setDescription('Changelog notes').setRequired(true)),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member) && !ctx.perms.hasRole(interaction.member, 'developer')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff or Developer only.')], flags: MessageFlags.Ephemeral });
        }
        const ver = interaction.options.getString('version', true);
        const changes = interaction.options.getString('changes', true);
        const ch = await ctx.client.channels.fetch(ctx.config.channels.changelog).catch(() => null);
        if (!ch || !ch.isTextBased()) return;
        await ch.send({
          embeds: [createEmbed(ctx.settings, { title: `📰 WEST HAVEN GAZETTE — ${ver}`, description: changes, colorKey: 'parchment' })],
        });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'PUBLISHED', `Posted changelog to <#${ch.id}>.`)], flags: MessageFlags.Ephemeral });
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('postnotice')
        .setDescription('Staff / Dev: post a parchment notice-board embed to a channel')
        .addStringOption((o) => o.setName('title').setDescription('Notice title').setRequired(true))
        .addStringOption((o) => o.setName('body').setDescription('Notice text').setRequired(true))
        .addChannelOption((o) => o.setName('channel').setDescription('Target channel (defaults to current)')),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member) && !ctx.perms.hasRole(interaction.member, 'developer')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff or Developer only.')], flags: MessageFlags.Ephemeral });
        }
        const title = interaction.options.getString('title', true);
        const body = interaction.options.getString('body', true);
        const targetCh = interaction.options.getChannel('channel') || interaction.channel;
        await targetCh.send({
          embeds: [createEmbed(ctx.settings, { title: title.toUpperCase(), description: body, colorKey: 'parchment' })],
        });
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'NOTICE POSTED', `Posted notice in <#${targetCh.id}>.`)], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  async init(ctx) {
    // Prime CPU baseline
    sampleCpuPercent();
    await pollServerStatus(ctx).catch(() => {});

    // Every 1 min: status embed + restart warnings
    cron.schedule(ctx.settings.status?.pollCron || '* * * * *', () => {
      if (ctx.client.isReady()) pollServerStatus(ctx).catch(() => {});
    });

    // Every 5 min: rename Players voice channel + VPS performance
    cron.schedule(ctx.settings.status?.voiceRenameCron || '*/5 * * * *', async () => {
      if (!ctx.client.isReady()) return;

      // Rename Players: X/64 voice channel
      if (currentPlayers !== lastRenamedCount) {
        const vc = await ctx.client.channels.fetch(ctx.config.channels.player_count).catch(() => null);
        if (vc) {
          const maxP = ctx.settings.maxPlayers || 64;
          await vc.setName(`Players: ${currentPlayers}/${maxP}`).catch(() => {});
          lastRenamedCount = currentPlayers;
        }
      }

      // VPS CPU / RAM / Disk
      const stats = getSystemStats();
      const perfCh = await ctx.client.channels.fetch(ctx.config.channels.server_performance).catch(() => null);
      if (perfCh && perfCh.isTextBased()) {
        await perfCh
          .send({
            embeds: [
              infoEmbed(
                ctx.settings,
                'Server Performance',
                `CPU: **${stats.cpuPct}%** | RAM: **${stats.ramPct}%** | Disk Free: **${stats.diskFreeGb ?? 'N/A'} GB** | Players: **${currentPlayers}/${ctx.settings.maxPlayers || 64}**`
              ),
            ],
          })
          .catch(() => {});
      }

      const cpuMax = ctx.settings.status?.cpuAlertPercent || 90;
      const ramMax = ctx.settings.status?.ramAlertPercent || 90;
      if (stats.cpuPct >= cpuMax || stats.ramPct >= ramMax) {
        highResourceStreak++;
        if (highResourceStreak >= 2) {
          await sendAdminAlert(
            ctx,
            'High VPS Resource Usage',
            `Sustained high usage for 5+ min — CPU: **${stats.cpuPct}%**, RAM: **${stats.ramPct}%**`
          );
          highResourceStreak = 0;
        }
      } else {
        highResourceStreak = 0;
      }

      const minDisk = ctx.settings.status?.diskMinFreeGb || 10;
      if (stats.diskFreeGb !== null && stats.diskFreeGb < minDisk) {
        await sendAdminAlert(
          ctx,
          'Low Disk Space',
          `Free disk space is **${stats.diskFreeGb} GB** (below ${minDisk} GB threshold).`
        );
      }
    });

    // Daily peak players summary at 23:59 UTC
    cron.schedule('59 23 * * *', async () => {
      if (!ctx.client.isReady()) return;
      const perfCh = await ctx.client.channels.fetch(ctx.config.channels.server_performance).catch(() => null);
      if (perfCh && perfCh.isTextBased()) {
        await perfCh
          .send({
            embeds: [
              createEmbed(ctx.settings, {
                title: 'Daily Peak Players Summary',
                description: `Peak concurrent players today: **${dailyPeakPlayers}/${ctx.settings.maxPlayers || 64}**`,
                colorKey: 'gold',
              }),
            ],
          })
          .catch(() => {});
      }
      dailyPeakPlayers = currentPlayers;
    });
  },
};
