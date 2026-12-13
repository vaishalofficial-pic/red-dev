/**
 * ============================================================================
 * Stage 6 — Game & Voice Logs Module
 * ============================================================================
 * - POST /api/logs for wh-bridge (joins, deaths, money, items, admin, anticheat)
 * - Voice state logging to log_voice
 * ============================================================================
 */

'use strict';

const { Events } = require('discord.js');
const { warnEmbed } = require('../../utils/embeds');

const ALLOWED_CATEGORIES = new Set([
  'joins',
  'leaves',
  'deaths',
  'money',
  'items',
  'admin',
  'moderation',
  'anticheat',
  'tickets',
  'voice',
  'applications',
  'messages',
  'roles',
  'safety',
]);

module.exports = {
  name: 'logs',

  registerRoutes(app, ctx) {
    app.post('/api/logs', async (req, res) => {
      const body = req.body || {};
      const events = Array.isArray(body.events) ? body.events : [body];

      let accepted = 0;
      for (const ev of events) {
        if (!ev || !ev.category || !ALLOWED_CATEGORIES.has(ev.category)) continue;
        await ctx.logger.log(
          ev.category,
          {
            title: ev.title || `Game Log: ${ev.category}`,
            description: ev.description || '',
            colorKey: ev.colorKey || (ev.category === 'anticheat' ? 'danger' : 'info'),
            fields: Array.isArray(ev.fields) ? ev.fields : undefined,
          },
          {
            actorId: ev.actorId || null,
            targetId: ev.targetId || null,
            action: ev.action || ev.category,
            summary: ev.summary || ev.title,
            details: ev.details || null,
          }
        );

        // Economy audit alert for large transfers
        const threshold = ctx.settings.logging?.largeMoneyAlertThreshold || 500;
        if (ev.category === 'money' && Number(ev.details?.amount) >= threshold) {
          const alertCh = await ctx.client.channels.fetch(ctx.config.channels.server_alerts).catch(() => null);
          if (alertCh && alertCh.isTextBased()) {
            await alertCh.send({
              embeds: [
                warnEmbed(
                  ctx.settings,
                  'LARGE ECONOMY TRANSACTION',
                  `${ev.description || ev.title}\nAmount: **$${ev.details.amount}** (threshold: $${threshold})`
                ),
              ],
            }).catch(() => {});
          }
        }
        accepted++;
      }

      res.json({ ok: true, accepted });
    });
  },

  events: [
    {
      event: Events.VoiceStateUpdate,
      async execute(oldState, newState, ctx) {
        if (newState.guild.id !== ctx.config.guildId) return;
        const member = newState.member || oldState.member;
        if (!member || member.user.bot) return;

        let desc = null;
        if (!oldState.channelId && newState.channelId) {
          desc = `<@${member.id}> joined <#${newState.channelId}>.`;
        } else if (oldState.channelId && !newState.channelId) {
          desc = `<@${member.id}> left <#${oldState.channelId}>.`;
        } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
          desc = `<@${member.id}> moved from <#${oldState.channelId}> to <#${newState.channelId}>.`;
        }
        if (!desc) return;

        await ctx.logger.log(
          'voice',
          { title: 'VOICE ACTIVITY', description: desc, colorKey: 'dust' },
          { actorId: member.id, action: 'voice_state' }
        );
      },
    },
    {
      event: Events.MessageDelete,
      async execute(message, ctx) {
        if (!message.guild || message.guild.id !== ctx.config.guildId || message.author?.bot) return;
        await ctx.logger.log(
          'messages',
          {
            title: 'MESSAGE DELETED',
            description: `Author: ${message.author ? `<@${message.author.id}>` : 'Unknown'}\nChannel: <#${message.channelId}>\nContent:\n${(message.content || '*No text*').slice(0, 1500)}`,
            colorKey: 'blood_red',
          },
          { actorId: message.author?.id, action: 'message_delete' }
        );
      },
    },
    {
      event: Events.MessageUpdate,
      async execute(oldMsg, newMsg, ctx) {
        if (!newMsg.guild || newMsg.guild.id !== ctx.config.guildId || newMsg.author?.bot) return;
        if (oldMsg.content === newMsg.content) return;
        await ctx.logger.log(
          'messages',
          {
            title: 'MESSAGE EDITED',
            description: `Author: <@${newMsg.author.id}>\nChannel: <#${newMsg.channelId}>\n**Before:** ${(oldMsg.content || '*empty*').slice(0, 700)}\n**After:** ${(newMsg.content || '*empty*').slice(0, 700)}`,
            colorKey: 'gold',
          },
          { actorId: newMsg.author.id, action: 'message_edit' }
        );
      },
    },
    {
      event: Events.GuildMemberUpdate,
      async execute(oldMember, newMember, ctx) {
        if (newMember.guild.id !== ctx.config.guildId) return;
        const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
        const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
        if (added.size === 0 && removed.size === 0) return;

        const parts = [];
        if (added.size > 0) parts.push(`**Added:** ${added.map((r) => r.name).join(', ')}`);
        if (removed.size > 0) parts.push(`**Removed:** ${removed.map((r) => r.name).join(', ')}`);

        await ctx.logger.log(
          'roles',
          {
            title: 'ROLE CHANGE',
            description: `Member: <@${newMember.id}>\n${parts.join('\n')}`,
            colorKey: 'parchment',
          },
          { targetId: newMember.id, action: 'role_update' }
        );
      },
    },
  ],
};
