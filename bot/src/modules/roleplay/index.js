/**
 * ============================================================================
 * Stage 9 — Roleplay Tools Module
 * ============================================================================
 * - /character register (approval -> 📇-character-registry)
 * - /article (newspaper submissions -> 🗞️-the-newspaper)
 * - /bounty create | claim (🔫-bounty-board) + POST /api/roleplay/bounty
 * - /create-business, /create-gang (Admin+)
 * - /event create (🎯-events + Discord Scheduled Event in IST + 30m reminder)
 * - /classified post (🪧-classifieds, 7-day expiry)
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');
const { nextNumber } = require('../../utils/numbering');

const remindedEvents = new Set();

module.exports = {
  name: 'roleplay',

  registerRoutes(app, ctx) {
    // In-game bounty mirroring from wh-bridge
    app.post('/api/roleplay/bounty', async (req, res) => {
      const { targetName, crime, reward, issuedBy } = req.body || {};
      if (!targetName || !crime || !reward) return res.status(400).json({ ok: false, error: 'Missing fields' });
      const ch = await ctx.client.channels.fetch(ctx.config.channels.bounty_board).catch(() => null);
      let msgId = null;
      if (ch && ch.isTextBased()) {
        const msg = await ch.send({
          embeds: [
            createEmbed(ctx.settings, {
              title: `🔫 WANTED — ${targetName}`,
              description: `**Crime:** ${crime}\n**Reward:** ${reward}\n**Issued By:** ${issuedBy || 'Sheriff Office'}`,
              colorKey: 'blood_red',
            }),
          ],
        }).catch(() => null);
        msgId = msg?.id || null;
      }
      await ctx.pool.query(
        `INSERT INTO wh_bounties (target_name, crime, reward, issued_by, message_id) VALUES (?, ?, ?, ?, ?)`,
        [targetName, crime, String(reward), issuedBy || 'IN_GAME', msgId]
      );
      res.json({ ok: true });
    });
  },

  async init(ctx) {
    // Expire classifieds after 7 days
    cron.schedule('0 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      const [rows] = await ctx.pool.query(
        `SELECT id, message_id FROM wh_classifieds WHERE expired = 0 AND expires_at <= NOW()`
      );
      if (rows.length === 0) return;
      const ch = await ctx.client.channels.fetch(ctx.config.channels.classifieds).catch(() => null);
      for (const r of rows) {
        if (ch && ch.isTextBased() && r.message_id) {
          const msg = await ch.messages.fetch(r.message_id).catch(() => null);
          if (msg) await msg.delete().catch(() => {});
        }
        await ctx.pool.query('UPDATE wh_classifieds SET expired = 1 WHERE id = ?', [r.id]);
      }
    });

    // Every 5 min: 30-minute reminder for Discord Scheduled Events
    cron.schedule('*/5 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
      if (!guild) return;
      const events = await guild.scheduledEvents.fetch().catch(() => null);
      if (!events) return;
      const eventsCh = await ctx.client.channels.fetch(ctx.config.channels.events).catch(() => null);
      if (!eventsCh || !eventsCh.isTextBased()) return;

      const now = Date.now();
      for (const ev of events.values()) {
        if (!ev.scheduledStartTimestamp || remindedEvents.has(ev.id)) continue;
        const diffMin = (ev.scheduledStartTimestamp - now) / 60_000;
        if (diffMin > 0 && diffMin <= 30) {
          remindedEvents.add(ev.id);
          const ping = ctx.config.roles.ping_events ? `<@&${ctx.config.roles.ping_events}>` : undefined;
          await eventsCh
            .send({
              content: ping,
              embeds: [
                warnEmbed(
                  ctx.settings,
                  `🎯 EVENT STARTING SOON — ${ev.name}`,
                  `Starts <t:${Math.floor(ev.scheduledStartTimestamp / 1000)}:R>!`
                ),
              ],
            })
            .catch(() => {});
        }
      }
    });
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('character')
        .setDescription('Register an 1899 character')
        .addSubcommand((s) =>
          s
            .setName('register')
            .setDescription('Submit a character for the town registry')
            .addStringOption((o) => o.setName('name').setDescription('Character full name').setRequired(true))
            .addStringOption((o) => o.setName('age').setDescription('Age').setRequired(true))
            .addStringOption((o) => o.setName('origin').setDescription('Origin / hometown').setRequired(true))
            .addStringOption((o) => o.setName('bio').setDescription('Short IC biography').setRequired(true))
            .addStringOption((o) => o.setName('photo').setDescription('Optional image URL'))
        ),
      async execute(interaction, ctx) {
        const name = interaction.options.getString('name', true).trim();
        const age = interaction.options.getString('age', true).trim();
        const origin = interaction.options.getString('origin', true).trim();
        const bio = interaction.options.getString('bio', true).trim();
        const photo = interaction.options.getString('photo')?.trim() || null;

        const charNumber = await nextNumber(ctx.pool, 'CHAR', 'CHAR', 4);
        const [res] = await ctx.pool.query(
          `INSERT INTO wh_characters (char_number, discord_id, name, age, origin, bio, photo_url) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [charNumber, interaction.user.id, name, age, origin, bio, photo]
        );

        const appsCh = await ctx.client.channels.fetch(ctx.config.channels.applications).catch(() => null);
        if (appsCh && appsCh.isTextBased()) {
          await appsCh.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: `CHARACTER REGISTRATION — ${charNumber}`,
                description: `Player: <@${interaction.user.id}>\n**Name:** ${name} (${age})\n**Origin:** ${origin}\n**Bio:** ${bio}`,
                colorKey: 'parchment',
                thumbnailUrl: photo || undefined,
              }),
            ],
            components: [
              new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`rp:char_approve:${res.insertId}`).setLabel('Approve').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`rp:char_deny:${res.insertId}`).setLabel('Deny').setStyle(ButtonStyle.Danger)
              ),
            ],
          });
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'SUBMITTED', `Submitted **${name}** (${charNumber}) for staff approval.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('article')
        .setDescription('Submit an in-character article to The West Haven Gazette')
        .addStringOption((o) => o.setName('title').setDescription('Headline').setRequired(true))
        .addStringOption((o) => o.setName('body').setDescription('Article text').setRequired(true)),
      async execute(interaction, ctx) {
        const title = interaction.options.getString('title', true).trim();
        const body = interaction.options.getString('body', true).trim();
        const [res] = await ctx.pool.query(
          `INSERT INTO wh_articles (author_discord_id, title, body) VALUES (?, ?, ?)`,
          [interaction.user.id, title, body]
        );
        const subCh = await ctx.client.channels.fetch(ctx.config.channels.news_submissions).catch(() => null);
        if (subCh && subCh.isTextBased()) {
          await subCh.send({
            embeds: [createEmbed(ctx.settings, { title: `ARTICLE SUBMISSION: ${title}`, description: `${body}\n\n*By <@${interaction.user.id}>*`, colorKey: 'parchment' })],
            components: [
              new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`rp:art_pub:${res.insertId}`).setLabel('Publish to Gazette').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`rp:art_rej:${res.insertId}`).setLabel('Reject').setStyle(ButtonStyle.Danger)
              ),
            ],
          });
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'ARTICLE SUBMITTED', 'Sent to the Newspaper Writers for review.')], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('bounty')
        .setDescription('Lawman: post or claim a bounty')
        .addSubcommand((s) =>
          s
            .setName('create')
            .setDescription('Post a new wanted bounty')
            .addStringOption((o) => o.setName('name').setDescription('Outlaw name').setRequired(true))
            .addStringOption((o) => o.setName('crime').setDescription('Crimes committed').setRequired(true))
            .addStringOption((o) => o.setName('reward').setDescription('Reward amount').setRequired(true))
            .addStringOption((o) => o.setName('image').setDescription('Optional image URL'))
        )
        .addSubcommand((s) =>
          s
            .setName('claim')
            .setDescription('Close an open bounty')
            .addIntegerOption((o) => o.setName('id').setDescription('Bounty ID').setRequired(true))
            .addStringOption((o) => o.setName('claimer').setDescription('Who claimed it').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.hasRole(interaction.member, 'lawman') && !ctx.perms.isStaff(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Lawman or Staff only.')], flags: MessageFlags.Ephemeral });
        }
        const sub = interaction.options.getSubcommand();
        if (sub === 'create') {
          const name = interaction.options.getString('name', true);
          const crime = interaction.options.getString('crime', true);
          const reward = interaction.options.getString('reward', true);
          const image = interaction.options.getString('image') || null;
          const [res] = await ctx.pool.query(
            `INSERT INTO wh_bounties (target_name, crime, reward, image_url, issued_by) VALUES (?, ?, ?, ?, ?)`,
            [name, crime, reward, image, interaction.user.id]
          );
          const ch = await ctx.client.channels.fetch(ctx.config.channels.bounty_board).catch(() => null);
          if (ch && ch.isTextBased()) {
            const msg = await ch.send({
              embeds: [
                createEmbed(ctx.settings, {
                  title: `🔫 BOUNTY #${res.insertId} — ${name}`,
                  description: `**Crime:** ${crime}\n**Reward:** ${reward}\n**Issued By:** <@${interaction.user.id}>`,
                  colorKey: 'blood_red',
                  imageUrl: image || undefined,
                }),
              ],
            });
            await ctx.pool.query('UPDATE wh_bounties SET message_id = ? WHERE id = ?', [msg.id, res.insertId]);
          }
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'BOUNTY POSTED', `Bounty #${res.insertId} posted.`)], flags: MessageFlags.Ephemeral });
        }

        const id = interaction.options.getInteger('id', true);
        const claimer = interaction.options.getString('claimer', true);
        const [[bounty]] = await ctx.pool.query('SELECT * FROM wh_bounties WHERE id = ?', [id]);
        if (!bounty) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Bounty not found.')], flags: MessageFlags.Ephemeral });
        await ctx.pool.query(`UPDATE wh_bounties SET status = 'claimed', claimed_by = ? WHERE id = ?`, [claimer, id]);
        if (bounty.message_id) {
          const ch = await ctx.client.channels.fetch(ctx.config.channels.bounty_board).catch(() => null);
          const msg = ch ? await ch.messages.fetch(bounty.message_id).catch(() => null) : null;
          if (msg) {
            await msg.edit({ embeds: [successEmbed(ctx.settings, `BOUNTY #${id} CLAIMED — ${bounty.target_name}`, `Claimed by **${claimer}**.`)] }).catch(() => {});
          }
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'BOUNTY CLAIMED', `Closed bounty #${id}.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('warrant')
        .setDescription('Lawman / Admin+: issue or clear an arrest warrant')
        .addSubcommand((s) =>
          s
            .setName('create')
            .setDescription('Issue an arrest warrant in #wanted-posters')
            .addStringOption((o) => o.setName('name').setDescription('Suspect IC name').setRequired(true))
            .addStringOption((o) => o.setName('charge').setDescription('Charges').setRequired(true))
        )
        .addSubcommand((s) =>
          s
            .setName('clear')
            .setDescription('Mark a warrant served/cleared')
            .addIntegerOption((o) => o.setName('id').setDescription('Warrant ID').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.hasRole(interaction.member, 'lawman') && !ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Lawman or Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const sub = interaction.options.getSubcommand();
        if (sub === 'create') {
          const name = interaction.options.getString('name', true).trim();
          const charge = interaction.options.getString('charge', true).trim();
          const [res] = await ctx.pool.query(
            `INSERT INTO wh_warrants (target_name, charge, issued_by) VALUES (?, ?, ?)`,
            [name, charge, interaction.user.id]
          );
          const ch = await ctx.client.channels.fetch(ctx.config.channels.wanted_posters).catch(() => null);
          if (ch && ch.isTextBased()) {
            const msg = await ch.send({
              embeds: [
                createEmbed(ctx.settings, {
                  title: `📜 ARREST WARRANT #${res.insertId} — ${name.toUpperCase()}`,
                  description: `**Charges:** ${charge}\n**Issued By:** <@${interaction.user.id}>`,
                  colorKey: 'blood_red',
                }),
              ],
            });
            await ctx.pool.query('UPDATE wh_warrants SET message_id = ? WHERE id = ?', [msg.id, res.insertId]);
          }
          return interaction.reply({ embeds: [successEmbed(ctx.settings, 'WARRANT ISSUED', `Warrant #${res.insertId} posted.`)], flags: MessageFlags.Ephemeral });
        }

        const id = interaction.options.getInteger('id', true);
        const [[w]] = await ctx.pool.query('SELECT * FROM wh_warrants WHERE id = ?', [id]);
        if (!w) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'NOT FOUND', 'Warrant not found.')], flags: MessageFlags.Ephemeral });
        await ctx.pool.query(`UPDATE wh_warrants SET status = 'cleared' WHERE id = ?`, [id]);
        if (w.message_id) {
          const ch = await ctx.client.channels.fetch(ctx.config.channels.wanted_posters).catch(() => null);
          const msg = ch ? await ch.messages.fetch(w.message_id).catch(() => null) : null;
          if (msg) await msg.edit({ embeds: [successEmbed(ctx.settings, `WARRANT #${id} CLEARED — ${w.target_name}`, `Cleared by <@${interaction.user.id}>.`)] }).catch(() => {});
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'WARRANT CLEARED', `Cleared warrant #${id}.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('event')
        .setDescription('Event Team / Staff: create a town event')
        .addSubcommand((s) =>
          s
            .setName('create')
            .setDescription('Create an event post and Discord Scheduled Event (IST)')
            .addStringOption((o) => o.setName('title').setDescription('Event title').setRequired(true))
            .addStringOption((o) => o.setName('time_ist').setDescription('YYYY-MM-DD HH:MM (IST)').setRequired(true))
            .addStringOption((o) => o.setName('location').setDescription('In-game location').setRequired(true))
            .addStringOption((o) => o.setName('description').setDescription('Event details').setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member) && !ctx.perms.hasRole(interaction.member, 'event_team')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Event Team or Staff only.')], flags: MessageFlags.Ephemeral });
        }
        const title = interaction.options.getString('title', true);
        const timeIst = interaction.options.getString('time_ist', true).trim();
        const location = interaction.options.getString('location', true);
        const desc = interaction.options.getString('description', true);

        const startDate = new Date(timeIst.replace(' ', 'T') + ':00+05:30');
        if (Number.isNaN(startDate.getTime())) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'INVALID DATE', 'Use `YYYY-MM-DD HH:MM` in IST.')], flags: MessageFlags.Ephemeral });
        }
        const endDate = new Date(startDate.getTime() + 2 * 3600_000);

        await interaction.guild.scheduledEvents
          .create({
            name: title,
            scheduledStartTime: startDate,
            scheduledEndTime: endDate,
            privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
            entityType: GuildScheduledEventEntityType.External,
            entityMetadata: { location },
            description: desc,
          })
          .catch(() => {});

        const eventsCh = await ctx.client.channels.fetch(ctx.config.channels.events).catch(() => null);
        if (eventsCh && eventsCh.isTextBased()) {
          const ping = ctx.config.roles.ping_events ? `<@&${ctx.config.roles.ping_events}>` : undefined;
          await eventsCh.send({
            content: ping,
            embeds: [
              createEmbed(ctx.settings, {
                title: `🎯 ${title.toUpperCase()}`,
                description: `${desc}\n\n**Location:** ${location}\n**When (IST):** ${timeIst} (<t:${Math.floor(startDate.getTime() / 1000)}:R>)`,
                colorKey: 'gold',
              }),
            ],
          });
        }
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'EVENT CREATED', `Scheduled **${title}** for ${timeIst} IST.`)], flags: MessageFlags.Ephemeral });
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('classified')
        .setDescription('Post an IC classified ad (expires in 7 days)')
        .addSubcommand((s) =>
          s
            .setName('post')
            .setDescription('Post a classified')
            .addStringOption((o) => o.setName('title').setDescription('Title').setRequired(true))
            .addStringOption((o) => o.setName('body').setDescription('Details').setRequired(true))
        ),
      async execute(interaction, ctx) {
        const title = interaction.options.getString('title', true);
        const body = interaction.options.getString('body', true);
        const ch = await ctx.client.channels.fetch(ctx.config.channels.classifieds).catch(() => null);
        let msgId = null;
        if (ch && ch.isTextBased()) {
          const msg = await ch.send({
            embeds: [createEmbed(ctx.settings, { title: `🪧 ${title.toUpperCase()}`, description: `${body}\n\n*Posted by <@${interaction.user.id}> • Expires in 7 days*`, colorKey: 'parchment' })],
          });
          msgId = msg.id;
        }
        await ctx.pool.query(
          `INSERT INTO wh_classifieds (author_discord_id, title, body, message_id, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
          [interaction.user.id, title, body, msgId]
        );
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'CLASSIFIED POSTED', 'Posted to #classifieds for 7 days.')], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  buttons: [
    {
      prefix: 'rp:char_approve:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Staff only.')], flags: MessageFlags.Ephemeral });
        const id = Number(interaction.customId.split(':')[2]);
        const [[chRow]] = await ctx.pool.query('SELECT * FROM wh_characters WHERE id = ?', [id]);
        if (!chRow || chRow.status !== 'pending') return;
        const regCh = await ctx.client.channels.fetch(ctx.config.channels.character_registry).catch(() => null);
        let msgId = null;
        if (regCh && regCh.isTextBased()) {
          const msg = await regCh.send({
            embeds: [
              createEmbed(ctx.settings, {
                title: `📇 REGISTERED RESIDENT — ${chRow.name.toUpperCase()}`,
                description: `**Registry ID:** ${chRow.char_number}\n**Player:** <@${chRow.discord_id}>\n**Age:** ${chRow.age}\n**Origin:** ${chRow.origin}\n\n${chRow.bio}`,
                colorKey: 'sage',
                thumbnailUrl: chRow.photo_url || undefined,
              }),
            ],
          });
          msgId = msg.id;
        }
        await ctx.pool.query(`UPDATE wh_characters SET status = 'approved', registry_message_id = ?, decided_by = ? WHERE id = ?`, [msgId, interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },

    {
      prefix: 'rp:char_deny:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member)) return;
        const id = Number(interaction.customId.split(':')[2]);
        await ctx.pool.query(`UPDATE wh_characters SET status = 'denied', decided_by = ? WHERE id = ?`, [interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },

    {
      prefix: 'rp:art_pub:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member) && !ctx.perms.hasRole(interaction.member, 'newspaper_writer')) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Newspaper Writers or Staff only.')], flags: MessageFlags.Ephemeral });
        }
        const id = Number(interaction.customId.split(':')[2]);
        const [[art]] = await ctx.pool.query('SELECT * FROM wh_articles WHERE id = ?', [id]);
        if (!art || art.status !== 'pending') return;
        const newsCh = await ctx.client.channels.fetch(ctx.config.channels.town_news).catch(() => null);
        let msgId = null;
        if (newsCh && newsCh.isTextBased()) {
          const msg = await newsCh.send({
            embeds: [createEmbed(ctx.settings, { title: `🗞️ THE WEST HAVEN GAZETTE — ${art.title}`, description: `${art.body}\n\n*Written by <@${art.author_discord_id}>*`, colorKey: 'parchment' })],
          });
          msgId = msg.id;
        }
        await ctx.pool.query(`UPDATE wh_articles SET status = 'published', published_message_id = ?, approved_by = ? WHERE id = ?`, [msgId, interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },

    {
      prefix: 'rp:art_rej:',
      async execute(interaction, ctx) {
        if (!ctx.perms.isStaff(interaction.member) && !ctx.perms.hasRole(interaction.member, 'newspaper_writer')) return;
        const id = Number(interaction.customId.split(':')[2]);
        await ctx.pool.query(`UPDATE wh_articles SET status = 'rejected', approved_by = ? WHERE id = ?`, [interaction.user.id, id]);
        return interaction.update({ components: [] });
      },
    },
  ],
};
