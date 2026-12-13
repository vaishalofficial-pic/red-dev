/**
 * ============================================================================
 * Stage 11 — Engagement Module
 * ============================================================================
 * - /streamer link + 5-min live check -> 🎥-traveling-shows
 * - Auto-embed suggestions in 📮-suggestion-box with 👍/👎 + thread + staff statuses
 * - /poll create -> 🗳️-town-vote
 * - /raffle start -> 🎁-raffles with fair random draw
 * - Member-count milestones in 📯-town-crier
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  SlashCommandBuilder,
} = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, DIVIDER } = require('../../utils/embeds');

const pollVotes = new Map(); // messageId -> Map<userId, optionIndex>
const announcedMilestones = new Set();
let leaderboardMsgId = null;

async function buildLeaderboardEmbed(ctx) {
  const [playRows] = await ctx.pool.query(
    `SELECT discord_id, playtime_minutes FROM wh_player_links WHERE playtime_minutes > 0 ORDER BY playtime_minutes DESC LIMIT 10`
  );
  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `**${i + 1}.**`);
  const playtimeText =
    playRows
      .map((r, i) => `${medal(i)} <@${r.discord_id}> — **${Math.floor(r.playtime_minutes / 60)}h ${r.playtime_minutes % 60}m**`)
      .join('\n') || 'No playtime recorded yet.';

  let wealthText = 'No character data yet.';
  let xpText = 'No XP/reputation data yet.';
  try {
    const [players] = await ctx.pool.query(`SELECT charinfo, money, metadata FROM players LIMIT 100`);
    const parsed = players.map((p) => {
      let name = 'Unknown';
      let cashBank = 0;
      let rep = 0;
      try {
        const ci = typeof p.charinfo === 'string' ? JSON.parse(p.charinfo) : p.charinfo;
        name = `${ci?.firstname || ''} ${ci?.lastname || ''}`.trim() || 'Settler';
      } catch {}
      try {
        const m = typeof p.money === 'string' ? JSON.parse(p.money) : p.money;
        cashBank = Number(m?.cash || 0) + Number(m?.bank || 0);
      } catch {}
      try {
        const md = typeof p.metadata === 'string' ? JSON.parse(p.metadata) : p.metadata;
        rep = Number(md?.xp || md?.reputation || md?.craftingrep || 0);
      } catch {}
      return { name, cashBank, rep };
    });

    const topWealth = [...parsed].sort((a, b) => b.cashBank - a.cashBank).slice(0, 10).filter((x) => x.cashBank > 0);
    if (topWealth.length > 0) {
      wealthText = topWealth.map((r, i) => `**${i + 1}.** ${r.name} — $${r.cashBank.toLocaleString('en-US')}`).join('\n');
    }
    const topXp = [...parsed].sort((a, b) => b.rep - a.rep).slice(0, 10).filter((x) => x.rep > 0);
    if (topXp.length > 0) {
      xpText = topXp.map((r, i) => `**${i + 1}.** ${r.name} — ${r.rep} XP`).join('\n');
    }
  } catch {
    // players table may not exist or differ
  }

  return createEmbed(ctx.settings, {
    title: '🏆 WEST HAVEN TOWN LEADERBOARD',
    colorKey: 'gold',
    fields: [
      { name: '⏳ Top Playtime', value: playtimeText.slice(0, 1024), inline: false },
      { name: '🪙 Richest Settlers', value: wealthText.slice(0, 1024), inline: true },
      { name: '⭐ Top In-Game XP', value: xpText.slice(0, 1024), inline: true },
    ],
  });
}

async function updateLeaderboardChannel(ctx) {
  const chId = ctx.config.channels.leaderboard;
  if (!chId) return;
  const ch = await ctx.client.channels.fetch(chId).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const embed = await buildLeaderboardEmbed(ctx);
  if (!leaderboardMsgId) {
    const msgs = await ch.messages.fetch({ limit: 10 }).catch(() => null);
    const existing = msgs?.find((m) => m.author.id === ctx.client.user.id && m.embeds?.[0]?.title?.includes('LEADERBOARD'));
    if (existing) leaderboardMsgId = existing.id;
  }
  if (leaderboardMsgId) {
    const msg = await ch.messages.fetch(leaderboardMsgId).catch(() => null);
    if (msg) {
      await msg.edit({ embeds: [embed] }).catch(() => {});
      return;
    }
  }
  const sent = await ch.send({ embeds: [embed] }).catch(() => null);
  if (sent) leaderboardMsgId = sent.id;
}

async function ensureQuickAssistPanel(ctx) {
  const ch = await ctx.client.channels.fetch(ctx.config.channels.how_to_join).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const msgs = await ch.messages.fetch({ limit: 20 }).catch(() => null);
  const exists = msgs?.some(
    (m) => m.author.id === ctx.client.user.id && m.components.some((r) => r.components.some((c) => c.customId === 'eng:assist:connect'))
  );
  if (exists) return;

  const connectCmd = process.env.FXSERVER_CONNECT || 'connect 127.0.0.1:30120';
  const inviteUrl = process.env.DISCORD_INVITE_URL || 'Ask a Marshal for an invite link';

  const embed = createEmbed(ctx.settings, {
    title: '🗺️ QUICK ASSIST & CONNECT',
    description: 'Everything you need to ride into **West Haven (1899)** smoothly.',
    colorKey: 'parchment',
    fields: [
      {
        name: 'F8 Connect Command',
        value: `\`\`\`\n${connectCmd}\n\`\`\``,
        inline: false,
      },
      {
        name: 'Discord Invite',
        value: inviteUrl,
        inline: false,
      },
      {
        name: 'Before You Launch',
        value:
          '• Keep the **Discord Desktop App** running before opening RedM.\n\n' +
          `• Need help? Click a button below or visit <#${ctx.config.channels.open_ticket}>.`,
        inline: false,
      },
    ],
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('eng:assist:connect').setLabel('How to Connect').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('eng:assist:desktop').setLabel('Discord Desktop Fix').setStyle(ButtonStyle.Secondary)
  );
  await ch.send({ embeds: [embed], components: [row] });
}

module.exports = {
  name: 'engagement',

  async init(ctx) {
    await ensureQuickAssistPanel(ctx).catch(() => {});
    await updateLeaderboardChannel(ctx).catch(() => {});
    cron.schedule('0 * * * *', () => {
      if (ctx.client.isReady()) updateLeaderboardChannel(ctx).catch(() => {});
    });
    // Every 1 min: check ended raffles
    cron.schedule('* * * * *', async () => {
      if (!ctx.client.isReady()) return;
      const [ended] = await ctx.pool.query(`SELECT * FROM wh_raffles WHERE ended = 0 AND ends_at <= NOW()`);
      if (ended.length === 0) return;

      const ch = await ctx.client.channels.fetch(ctx.config.channels.giveaways).catch(() => null);
      for (const r of ended) {
        const [entries] = await ctx.pool.query(`SELECT discord_id FROM wh_raffle_entries WHERE raffle_id = ?`, [r.id]);
        const poolIds = entries.map((e) => e.discord_id);
        const winners = [];
        for (let i = 0; i < r.winners_count && poolIds.length > 0; i++) {
          const idx = Math.floor(Math.random() * poolIds.length);
          winners.push(poolIds.splice(idx, 1)[0]);
        }
        await ctx.pool.query(`UPDATE wh_raffles SET ended = 1 WHERE id = ?`, [r.id]);
        if (ch && ch.isTextBased()) {
          const winText = winners.length > 0 ? winners.map((id) => `<@${id}>`).join(', ') : 'No entries';
          await ch.send({
            content: winners.map((id) => `<@${id}>`).join(' ') || undefined,
            embeds: [successEmbed(ctx.settings, `🎁 RAFFLE ENDED — ${r.prize}`, `**Winners:** ${winText}`)],
          }).catch(() => {});
        }
      }
    });

    // Every 5 min: check streamer live status (Kick / Twitch public check)
    cron.schedule('*/5 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      const [streamers] = await ctx.pool.query(`SELECT * FROM wh_streamers`);
      const ch = await ctx.client.channels.fetch(ctx.config.channels.streams).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      for (const s of streamers) {
        let isLive = false;
        let title = '';
        let url = '';

        if (s.platform === 'kick') {
          try {
            const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(s.channel_name)}`, { signal: AbortSignal.timeout(4000) });
            if (res.ok) {
              const data = await res.json();
              if (data?.livestream?.is_live) {
                title = data.livestream.session_title || '';
                isLive = title.toLowerCase().includes('west haven');
                url = `https://kick.com/${s.channel_name}`;
              }
            }
          } catch {}
        } else if (s.platform === 'twitch' && process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET) {
          try {
            const tokRes = await fetch(
              `https://id.twitch.tv/oauth2/token?client_id=${process.env.TWITCH_CLIENT_ID}&client_secret=${process.env.TWITCH_CLIENT_SECRET}&grant_type=client_credentials`,
              { method: 'POST', signal: AbortSignal.timeout(4000) }
            );
            const tok = tokRes.ok ? await tokRes.json() : null;
            if (tok?.access_token) {
              const stRes = await fetch(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(s.channel_name)}`, {
                headers: { 'Client-ID': process.env.TWITCH_CLIENT_ID, Authorization: `Bearer ${tok.access_token}` },
                signal: AbortSignal.timeout(4000),
              });
              const stData = stRes.ok ? await stRes.json() : null;
              const live = stData?.data?.[0];
              if (live) {
                title = live.title || '';
                isLive = title.toLowerCase().includes('west haven');
                url = `https://twitch.tv/${s.channel_name}`;
              }
            }
          } catch {}
        } else if (s.platform === 'youtube' && process.env.YOUTUBE_API_KEY) {
          try {
            const ytRes = await fetch(
              `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(s.channel_name)}&eventType=live&type=video&key=${process.env.YOUTUBE_API_KEY}`,
              { signal: AbortSignal.timeout(4000) }
            );
            const ytData = ytRes.ok ? await ytRes.json() : null;
            const live = ytData?.items?.[0];
            if (live) {
              title = live.snippet?.title || '';
              isLive = title.toLowerCase().includes('west haven');
              url = `https://youtube.com/watch?v=${live.id?.videoId}`;
            }
          } catch {}
        }

        if (isLive && !s.is_live) {
          await ctx.pool.query(`UPDATE wh_streamers SET is_live = 1, last_notified_at = NOW() WHERE discord_id = ?`, [s.discord_id]);
          const ping = ctx.config.roles.ping_streams ? `<@&${ctx.config.roles.ping_streams}>` : undefined;
          await ch.send({
            content: ping,
            embeds: [
              createEmbed(ctx.settings, {
                title: '🎥 A TRAVELING SHOW HAS BEGUN',
                description: `<@${s.discord_id}> is live on **${s.platform}**!\n**Title:** ${title}\n${url}`,
                colorKey: 'gold',
              }),
            ],
          }).catch(() => {});
        } else if (!isLive && s.is_live) {
          await ctx.pool.query(`UPDATE wh_streamers SET is_live = 0 WHERE discord_id = ?`, [s.discord_id]);
        }
      }
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('streamer')
        .setDescription('Link your stream for West Haven go-live alerts')
        .addSubcommand((s) =>
          s
            .setName('link')
            .setDescription('Link Twitch, YouTube, or Kick')
            .addStringOption((o) =>
              o.setName('platform').setDescription('Platform').setRequired(true).addChoices({ name: 'Kick', value: 'kick' }, { name: 'Twitch', value: 'twitch' }, { name: 'YouTube', value: 'youtube' })
            )
            .addStringOption((o) => o.setName('channel').setDescription('Channel handle/name').setRequired(true))
        ),
      async execute(interaction, ctx) {
        const platform = interaction.options.getString('platform', true);
        const channel = interaction.options.getString('channel', true).trim();
        await ctx.pool.query(
          `INSERT INTO wh_streamers (discord_id, platform, channel_name) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE platform = VALUES(platform), channel_name = VALUES(channel_name)`,
          [interaction.user.id, platform, channel]
        );
        if (ctx.config.roles.streamer) await interaction.member.roles.add(ctx.config.roles.streamer).catch(() => {});
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'STREAMER LINKED', `Linked **${platform}** channel \`${channel}\`.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('poll')
        .setDescription('Staff: create a town vote in #town-vote')
        .addSubcommand((s) =>
          s
            .setName('create')
            .setDescription('Create a poll')
            .addStringOption((o) => o.setName('question').setDescription('Poll question').setRequired(true))
            .addStringOption((o) => o.setName('options').setDescription('Comma-separated options (2-5)').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const question = interaction.options.getString('question', true);
        const opts = interaction.options.getString('options', true).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5);
        if (opts.length < 2) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'INVALID OPTIONS', 'Provide 2–5 comma-separated options.')], flags: MessageFlags.Ephemeral });

        const ch = await ctx.client.channels.fetch(ctx.config.channels.polls).catch(() => null);
        if (!ch || !ch.isTextBased()) return;

        const row = new ActionRowBuilder().addComponents(
          opts.map((label, idx) => new ButtonBuilder().setCustomId(`eng:poll:${idx}`).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary))
        );
        const msg = await ch.send({
          embeds: [
            createEmbed(ctx.settings, {
              title: `🗳️ TOWN VOTE — ${question}`,
              description: opts.map((o, i) => `**${i + 1}.** ${o} — 0 votes`).join('\n'),
              colorKey: 'parchment',
            }),
          ],
          components: [row],
        });
        pollVotes.set(msg.id, new Map());
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'POLL CREATED', `Posted in <#${ch.id}>.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('raffle')
        .setDescription('Staff: start a raffle in #raffles')
        .addSubcommand((s) =>
          s
            .setName('start')
            .setDescription('Start a raffle')
            .addStringOption((o) => o.setName('prize').setDescription('Prize').setRequired(true))
            .addIntegerOption((o) => o.setName('minutes').setDescription('Duration in minutes').setRequired(true))
            .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const prize = interaction.options.getString('prize', true);
        const mins = Math.max(interaction.options.getInteger('minutes', true), 1);
        const winners = Math.max(interaction.options.getInteger('winners', true), 1);

        const [res] = await ctx.pool.query(
          `INSERT INTO wh_raffles (prize, winners_count, ends_at, host_id) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), ?)`,
          [prize, winners, mins, interaction.user.id]
        );
        const ch = await ctx.client.channels.fetch(ctx.config.channels.giveaways).catch(() => null);
        if (ch && ch.isTextBased()) {
          const endTs = Math.floor((Date.now() + mins * 60_000) / 1000);
          const msg = await ch.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: `🎁 TOWN RAFFLE — ${prize}`,
                description: `Winners: **${winners}**\nEnds: <t:${endTs}:R>\nHost: <@${interaction.user.id}>`,
                colorKey: 'gold',
              }),
            ],
            components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`eng:raffle:${res.insertId}`).setLabel('Enter Raffle').setStyle(ButtonStyle.Success))],
          });
          await ctx.pool.query('UPDATE wh_raffles SET message_id = ? WHERE id = ?', [msg.id, res.insertId]);
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'RAFFLE STARTED', `Started raffle #${res.insertId}.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder().setName('leaderboard').setDescription('View the West Haven playtime, wealth, and XP leaderboard'),
      async execute(interaction, ctx) {
        return interaction.reply({ embeds: [await buildLeaderboardEmbed(ctx)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder().setName('connect').setDescription('Get the West Haven F8 connect address, Discord invite, and quick assist'),
      async execute(interaction, ctx) {
        const connectCmd = process.env.FXSERVER_CONNECT || 'connect 127.0.0.1:30120';
        const inviteUrl = process.env.DISCORD_INVITE_URL || 'Ask a Marshal for an invite link';
        return interaction.reply({
          embeds: [
            infoEmbed(
              ctx.settings,
              '🚂 CONNECT TO WEST HAVEN',
              `**F8 Connect:** \`${connectCmd}\`\n**Discord Invite:** ${inviteUrl}\n\n` +
                '1. Open the **Discord Desktop App** (not web browser).\n' +
                '2. Launch **RedM** and press **F8**, then paste the connect command above.'
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],

  buttons: [
    {
      prefix: 'eng:poll:',
      async execute(interaction, ctx) {
        const idx = Number(interaction.customId.split(':')[2]);
        let votes = pollVotes.get(interaction.message.id);
        if (!votes) {
          votes = new Map();
          pollVotes.set(interaction.message.id, votes);
        }
        votes.set(interaction.user.id, idx);

        const row = interaction.message.components[0];
        const counts = new Array(row.components.length).fill(0);
        for (const v of votes.values()) if (counts[v] !== undefined) counts[v]++;

        const desc = row.components.map((c, i) => `**${i + 1}.** ${c.label} — ${counts[i]} vote(s)`).join('\n');
        const old = interaction.message.embeds[0];
        await interaction.update({
          embeds: [createEmbed(ctx.settings, { title: old?.title || 'TOWN VOTE', description: desc, colorKey: 'parchment' })],
        });
      },
    },

    {
      prefix: 'eng:raffle:',
      async execute(interaction, ctx) {
        const raffleId = Number(interaction.customId.split(':')[2]);
        await ctx.pool.query(
          `INSERT IGNORE INTO wh_raffle_entries (raffle_id, discord_id) VALUES (?, ?)`,
          [raffleId, interaction.user.id]
        );
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'ENTERED', 'Your name is in the hat!')], flags: MessageFlags.Ephemeral });
      },
    },

    {
      prefix: 'eng:assist:',
      async execute(interaction, ctx) {
        const kind = interaction.customId.split(':')[2];
        const connectCmd = process.env.FXSERVER_CONNECT || 'connect 127.0.0.1:30120';
        if (kind === 'connect') {
          return interaction.reply({
            embeds: [
              infoEmbed(
                ctx.settings,
                'HOW TO CONNECT',
                `1. Make sure you have the **Settler** role.\n2. Open the **Discord Desktop App** before launching RedM.\n3. Press **F8** in RedM and run:\n\`${connectCmd}\``
              ),
            ],
            flags: MessageFlags.Ephemeral,
          });
        }
        return interaction.reply({
          embeds: [
            infoEmbed(
              ctx.settings,
              'DISCORD DESKTOP FIX',
              'If RedM says Discord is not detected:\n1. Close RedM and Discord completely.\n2. Start the **Discord Desktop App** (not Chrome/Edge).\n3. Wait 10 seconds, then launch RedM.'
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
      },
    },

    {
      prefix: 'eng:sug:',
      async execute(interaction, ctx) {
        const [, , action, sugIdStr] = interaction.customId.split(':');
        const sugId = Number(sugIdStr);
        const [[sug]] = await ctx.pool.query('SELECT * FROM wh_suggestions WHERE id = ?', [sugId]);
        if (!sug) return;

        if (['accepted', 'planned', 'denied'].includes(action)) {
          if (!ctx.perms.isStaff(interaction.member)) {
            return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
          }
          await ctx.pool.query('UPDATE wh_suggestions SET status = ? WHERE id = ?', [action, sugId]);
          const colorMap = { accepted: 'sage', planned: 'gold', denied: 'blood_red' };
          const old = interaction.message.embeds[0];
          return interaction.update({
            embeds: [createEmbed(ctx.settings, { title: `SUGGESTION #${sugId} — ${action.toUpperCase()}`, description: old?.description, colorKey: colorMap[action] })],
          });
        }

        const up = new Set(JSON.parse(sug.upvotes || '[]'));
        const down = new Set(JSON.parse(sug.downvotes || '[]'));
        if (action === 'up') { down.delete(interaction.user.id); up.add(interaction.user.id); }
        if (action === 'down') { up.delete(interaction.user.id); down.add(interaction.user.id); }
        await ctx.pool.query('UPDATE wh_suggestions SET upvotes = ?, downvotes = ? WHERE id = ?', [JSON.stringify([...up]), JSON.stringify([...down]), sugId]);

        const rows = interaction.message.components;
        rows[0].components[0] = ButtonBuilder.from(rows[0].components[0]).setLabel(`👍 ${up.size}`);
        rows[0].components[1] = ButtonBuilder.from(rows[0].components[1]).setLabel(`👎 ${down.size}`);
        return interaction.update({ components: rows });
      },
    },
  ],

  events: [
    {
      event: Events.MessageCreate,
      async execute(message, ctx) {
        if (message.author.bot) return;

        // Public Photo Gallery in 📷-photographs
        if (message.channelId === ctx.config.channels.media && message.attachments.size > 0) {
          await message.react('⭐').catch(() => {});
          await message.react('❤️').catch(() => {});
          await message.startThread({ name: `📷 Snapshot by ${message.author.username}`.slice(0, 90) }).catch(() => {});
          return;
        }

        if (message.channelId !== ctx.config.channels.suggestions) return;
        const content = message.content?.trim();
        if (!content) return;
        await message.delete().catch(() => {});

        const [res] = await ctx.pool.query(
          `INSERT INTO wh_suggestions (author_discord_id, content, upvotes, downvotes) VALUES (?, ?, '[]', '[]')`,
          [message.author.id, content]
        );
        const sugId = res.insertId;
        const msg = await message.channel.send({
          embeds: [
            createEmbed(ctx.settings, {
              title: `POSTMASTER SUGGESTION #${sugId}`,
              description: `${content}\n\n*Suggested by <@${message.author.id}>*`,
              colorKey: 'parchment',
            }),
          ],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId(`eng:sug:up:${sugId}`).setLabel('👍 0').setStyle(ButtonStyle.Success),
              new ButtonBuilder().setCustomId(`eng:sug:down:${sugId}`).setLabel('👎 0').setStyle(ButtonStyle.Danger),
              new ButtonBuilder().setCustomId(`eng:sug:accepted:${sugId}`).setLabel('Accept').setStyle(ButtonStyle.Primary),
              new ButtonBuilder().setCustomId(`eng:sug:planned:${sugId}`).setLabel('Planned').setStyle(ButtonStyle.Secondary),
              new ButtonBuilder().setCustomId(`eng:sug:denied:${sugId}`).setLabel('Deny').setStyle(ButtonStyle.Secondary)
            ),
          ],
        });
        const thread = await msg.startThread({ name: `Suggestion #${sugId}` }).catch(() => null);
        await ctx.pool.query('UPDATE wh_suggestions SET message_id = ?, thread_id = ? WHERE id = ?', [msg.id, thread?.id || null, sugId]);
      },
    },

    {
      event: Events.GuildMemberAdd,
      async execute(member, ctx) {
        if (member.user.bot || member.guild.id !== ctx.config.guildId) return;
        const milestones = ctx.settings.engagement?.memberMilestones || [];
        const cnt = member.guild.memberCount;
        if (milestones.includes(cnt) && !announcedMilestones.has(`m:${cnt}`)) {
          announcedMilestones.add(`m:${cnt}`);
          const ch = await ctx.client.channels.fetch(ctx.config.channels.announcements).catch(() => null);
          if (ch && ch.isTextBased()) {
            await ch.send({
              embeds: [successEmbed(ctx.settings, `🎉 ${cnt} TRAVELERS IN WEST HAVEN!`, `We just reached **${cnt} Discord members**! Thank you for riding with us.`)],
            }).catch(() => {});
          }
        }
      },
    },
  ],
};
