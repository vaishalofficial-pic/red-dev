/**
 * ============================================================================
 * Stage 8 — Community & Safety Module
 * ============================================================================
 * - AutoMod rules (en/ta/ml word lists + invite links + mention spam)
 * - Anti-raid join spike detection + /lockdown on|off
 * - Persistent "Choose Your Notices" & Language role picker panel
 * - Sticky reminder in 🍺-saloon every 50 messages
 * ============================================================================
 */

'use strict';

const {
  ActionRowBuilder,
  AutoModerationActionType,
  AutoModerationRuleEventType,
  AutoModerationRuleTriggerType,
  ButtonBuilder,
  ButtonStyle,
  Events,
  GuildVerificationLevel,
  MessageFlags,
  SlashCommandBuilder,
} = require('discord.js');
const { createEmbed, errorEmbed, infoEmbed, successEmbed, warnEmbed } = require('../../utils/embeds');

const joinTimestamps = [];
let lockdownActive = false;
let saloonMsgCounter = 0;
let lastStickyId = null;

async function setupAutoMod(ctx) {
  const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
  if (!guild) return;

  const existing = await guild.autoModerationRules.fetch().catch(() => null);
  if (!existing) return;

  const staffRoles = (ctx.settings.roleGroups?.staff || [])
    .map((k) => ctx.config.roles[k])
    .filter(Boolean);

  const ruleName = 'West Haven — Frontier Word & Invite Filter';
  if (!existing.some((r) => r.name === ruleName)) {
    const bw = ctx.settings.safety?.blockedWords || {};
    const keywords = [...(bw.en || []), ...(bw.ta || []), ...(bw.ml || [])].slice(0, 100);
    await guild.autoModerationRules
      .create({
        name: ruleName,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType: AutoModerationRuleTriggerType.Keyword,
        triggerMetadata: {
          keywordFilter: keywords,
          regexPatterns: ['discord\\.gg/[a-zA-Z0-9]+', 'discord\\.com/invite/[a-zA-Z0-9]+'],
        },
        actions: [{ type: AutoModerationActionType.BlockMessage, metadata: { customMessage: 'Blocked by West Haven AutoMod.' } }],
        exemptRoles: staffRoles,
        enabled: true,
        reason: 'Stage 8 AutoMod setup',
      })
      .catch((err) => console.warn('[Safety] AutoMod keyword rule skipped:', err.message));
  }

  const mentionRuleName = 'West Haven — Mass Mention Guard';
  if (!existing.some((r) => r.name === mentionRuleName)) {
    await guild.autoModerationRules
      .create({
        name: mentionRuleName,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType: AutoModerationRuleTriggerType.MentionSpam,
        triggerMetadata: { mentionTotalLimit: 6 },
        actions: [{ type: AutoModerationActionType.BlockMessage }],
        exemptRoles: staffRoles,
        enabled: true,
        reason: 'Stage 8 AutoMod mention spam',
      })
      .catch(() => {});
  }
}

async function ensureNoticesPanel(ctx) {
  const ch = await ctx.client.channels.fetch(ctx.config.channels.how_to_join).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const msgs = await ch.messages.fetch({ limit: 20 }).catch(() => null);
  const exists = msgs?.some(
    (m) => m.author.id === ctx.client.user.id && m.components.some((r) => r.components.some((c) => c.customId.startsWith('safety:ping:')))
  );
  if (exists) return;

  const embed = createEmbed(ctx.settings, {
    title: '🔔 CHOOSE YOUR NOTICES & LANGUAGE',
    description: 'Toggle optional town pings or switch your bot language below:',
    colorKey: 'parchment',
  });

  const pingRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('safety:ping:ping_announcements').setLabel('Town Crier').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('safety:ping:ping_events').setLabel('Events').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('safety:ping:ping_status').setLabel('Server Status').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('safety:ping:ping_streams').setLabel('Streams').setStyle(ButtonStyle.Secondary)
  );
  const langRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('lang:pick:en').setLabel('English').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('lang:pick:ta').setLabel('தமிழ்').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('lang:pick:ml').setLabel('മലയാളം').setStyle(ButtonStyle.Primary)
  );
  await ch.send({ embeds: [embed], components: [pingRow, langRow] });
}

async function setLockdown(ctx, enable, actorId = 'SYSTEM') {
  const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
  lockdownActive = enable;
  await guild.setVerificationLevel(enable ? GuildVerificationLevel.High : GuildVerificationLevel.Medium, `Lockdown ${enable ? 'ON' : 'OFF'}`).catch(() => {});
  if (enable) {
    await guild.disableInvites(true).catch(() => {});
  } else {
    await guild.disableInvites(false).catch(() => {});
  }

  const alertCh = await ctx.client.channels.fetch(ctx.config.channels.server_alerts).catch(() => null);
  if (alertCh && alertCh.isTextBased()) {
    await alertCh.send({
      content: ctx.config.roles.admin ? `<@&${ctx.config.roles.admin}>` : undefined,
      embeds: [warnEmbed(ctx.settings, enable ? '🚨 LOCKDOWN ENABLED' : '✅ LOCKDOWN LIFTED', `Triggered by: ${actorId === 'SYSTEM' ? 'Anti-Raid Guard' : `<@${actorId}>`}`)],
    }).catch(() => {});
  }

  await ctx.logger.log(
    'safety',
    { title: enable ? 'LOCKDOWN ENABLED' : 'LOCKDOWN DISABLED', description: `Actor: ${actorId}`, colorKey: enable ? 'blood_red' : 'sage' },
    { actorId, action: enable ? 'lockdown_on' : 'lockdown_off' }
  );
}

module.exports = {
  name: 'safety',

  async init(ctx) {
    await setupAutoMod(ctx);
    await ensureNoticesPanel(ctx);
  },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('lockdown')
        .setDescription('Admin+: toggle anti-raid server lockdown')
        .addStringOption((o) =>
          o.setName('state').setDescription('on or off').setRequired(true).addChoices({ name: 'on', value: 'on' }, { name: 'off', value: 'off' })
        ),
      async execute(interaction, ctx) {
        if (!ctx.perms.isAdmin(interaction.member)) {
          return interaction.reply({ embeds: [errorEmbed(ctx.settings, 'ACCESS DENIED', 'Admin+ required.')], flags: MessageFlags.Ephemeral });
        }
        const state = interaction.options.getString('state', true) === 'on';
        await setLockdown(ctx, state, interaction.user.id);
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'LOCKDOWN UPDATED', `Lockdown is now **${state ? 'ON' : 'OFF'}**.`)], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  buttons: [
    {
      prefix: 'safety:ping:',
      async execute(interaction, ctx) {
        const roleKey = interaction.customId.split(':')[2];
        const roleId = ctx.config.roles[roleKey];
        if (!roleId) return;
        const member = interaction.member;
        if (member.roles.cache.has(roleId)) {
          await member.roles.remove(roleId, 'Toggled notification role');
          return interaction.reply({ embeds: [infoEmbed(ctx.settings, 'NOTICE REMOVED', `Removed <@&${roleId}>.`)], flags: MessageFlags.Ephemeral });
        }
        await member.roles.add(roleId, 'Toggled notification role');
        return interaction.reply({ embeds: [successEmbed(ctx.settings, 'NOTICE ENABLED', `Added <@&${roleId}>.`)], flags: MessageFlags.Ephemeral });
      },
    },
  ],

  events: [
    {
      event: Events.GuildMemberAdd,
      async execute(member, ctx) {
        if (member.user.bot || member.guild.id !== ctx.config.guildId) return;
        const now = Date.now();
        const winMs = (ctx.settings.safety?.antiRaidWindowSeconds || 20) * 1000;
        const limit = ctx.settings.safety?.antiRaidJoins || 8;
        joinTimestamps.push(now);
        while (joinTimestamps.length > 0 && now - joinTimestamps[0] > winMs) joinTimestamps.shift();

        if (!lockdownActive && joinTimestamps.length >= limit) {
          await setLockdown(ctx, true, 'SYSTEM');
        }
      },
    },

    {
      event: Events.MessageCreate,
      async execute(message, ctx) {
        if (message.author.bot || message.channelId !== ctx.config.channels.general) return;
        saloonMsgCounter++;
        const every = ctx.settings.safety?.saloonStickyEveryMessages || 50;
        if (saloonMsgCounter >= every) {
          saloonMsgCounter = 0;
          if (lastStickyId) {
            const old = await message.channel.messages.fetch(lastStickyId).catch(() => null);
            if (old) await old.delete().catch(() => {});
          }
          const sent = await message.channel
            .send({
              embeds: [
                infoEmbed(
                  ctx.settings,
                  'SALOON REMINDER',
                  `Keep it friendly and 1899-themed! Read <#${ctx.config.channels.rules}> or open a ticket in <#${ctx.config.channels.open_ticket}> if you need staff.`
                ),
              ],
            })
            .catch(() => null);
          if (sent) lastStickyId = sent.id;
        }
      },
    },
  ],
};
