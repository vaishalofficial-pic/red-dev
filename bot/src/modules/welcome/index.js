/**
 * ============================================================================
 * Stage 3 — Welcome, Departures, Language Picker, Booster Perks & Population
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, Events, MessageFlags } = require('discord.js');
const { createEmbed, successEmbed } = require('../../utils/embeds');
const { t } = require('../../utils/i18n');

let lastPopCount = -1;

async function updatePopulationChannel(ctx) {
  const guild = await ctx.client.guilds.fetch(ctx.config.guildId).catch(() => null);
  if (!guild) return;
  const count = guild.memberCount;
  if (count === lastPopCount) return;

  const ch = await ctx.client.channels.fetch(ctx.config.channels.population_count).catch(() => null);
  if (ch) {
    await ch.setName(`Population: ${count.toLocaleString('en-US')}`).catch(() => {});
    lastPopCount = count;
  }
}

function buildLanguageRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('lang:pick:en').setLabel('English').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('lang:pick:ta').setLabel('தமிழ்').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('lang:pick:ml').setLabel('മലയാളം').setStyle(ButtonStyle.Secondary)
  );
}

module.exports = {
  name: 'welcome',
  buildLanguageRow,

  async init(ctx) {
    await updatePopulationChannel(ctx).catch(() => {});
    cron.schedule('*/10 * * * *', () => {
      if (ctx.client.isReady()) updatePopulationChannel(ctx).catch(() => {});
    });
  },

  buttons: [
    {
      prefix: 'lang:pick:',
      async execute(interaction, ctx) {
        const lang = interaction.customId.split(':')[2];
        const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
        const member = await guild.members.fetch(interaction.user.id).catch(() => null);
        if (!member) return;

        const langRoles = {
          en: ctx.config.roles.lang_en,
          ta: ctx.config.roles.lang_ta,
          ml: ctx.config.roles.lang_ml,
        };
        for (const [k, rid] of Object.entries(langRoles)) {
          if (!rid) continue;
          if (k === lang) {
            if (!member.roles.cache.has(rid)) await member.roles.add(rid, 'Language selected').catch(() => {});
          } else if (member.roles.cache.has(rid)) {
            await member.roles.remove(rid, 'Language switched').catch(() => {});
          }
        }

        const label = lang === 'ta' ? 'தமிழ்' : lang === 'ml' ? 'മലയാളം' : 'English';
        return interaction.reply({
          embeds: [successEmbed(ctx.settings, 'LANGUAGE UPDATED', `Your preferred language is now **${label}**.`)],
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],

  events: [
    {
      event: Events.GuildMemberAdd,
      async execute(member, ctx) {
        if (member.user.bot || member.guild.id !== ctx.config.guildId) return;

        // Assign Stranger role
        if (ctx.config.roles.unverified && !member.roles.cache.has(ctx.config.roles.unverified)) {
          await member.roles.add(ctx.config.roles.unverified, 'New arrival').catch(() => {});
        }

        // Account age check
        const ageDays = Math.floor((Date.now() - member.user.createdTimestamp) / 86_400_000);
        const minAge = ctx.settings.applications?.minAccountAgeDays || 7;
        if (ageDays < minAge) {
          await ctx.logger.log(
            'safety',
            {
              title: 'NEW ACCOUNT FLAGGED',
              description: `<@${member.id}> (${member.user.tag}) joined with an account only **${ageDays} day(s)** old (threshold: ${minAge} days).`,
              colorKey: 'gold',
            },
            { targetId: member.id, action: 'new_account_flag', details: { ageDays } }
          );
        }

        // Arrivals channel
        const arrivals = await ctx.client.channels.fetch(ctx.config.channels.arrivals).catch(() => null);
        if (arrivals && arrivals.isTextBased()) {
          const embed = createEmbed(ctx.settings, {
            title: 'A STRANGER RIDES INTO WEST HAVEN...',
            description:
              `Welcome, <@${member.id}>! You are traveler **#${member.guild.memberCount}**.\n\n` +
              `**Getting Started:**\n` +
              `1. Read the notices in <#${ctx.config.channels.rules}> and click **Sign the Ledger**.\n` +
              `2. Review <#${ctx.config.channels.how_to_join}>.\n` +
              `3. Submit your application in <#${ctx.config.channels.apply}>.`,
            colorKey: 'leather',
            imageType: 'welcome',
            fields: [
              { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
              { name: 'Member #', value: `${member.guild.memberCount}`, inline: true },
            ],
          });
          await arrivals.send({ embeds: [embed] }).catch(() => {});
        }

        // Welcome DM with language switcher
        await member
          .send({
            embeds: [
              createEmbed(ctx.settings, {
                title: t('en', 'welcome.dm_title'),
                description: t('en', 'welcome.dm_body', {
                  member: `<@${member.id}>`,
                  rules: `<#${ctx.config.channels.rules}>`,
                  apply: `<#${ctx.config.channels.apply}>`,
                }),
                colorKey: 'parchment',
              }),
            ],
            components: [buildLanguageRow()],
          })
          .catch(() => {});

        await ctx.logger.log(
          'joins',
          {
            title: 'MEMBER JOINED',
            description: `<@${member.id}> (${member.user.tag}) rode into West Haven.`,
            colorKey: 'sage',
          },
          { targetId: member.id, action: 'member_join' }
        );
      },
    },

    {
      event: Events.GuildMemberRemove,
      async execute(member, ctx) {
        if (member.user?.bot || member.guild.id !== ctx.config.guildId) return;

        const joinedAt = member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Unknown';
        const rolesList = member.roles?.cache
          ? member.roles.cache.filter((r) => r.id !== member.guild.roles.everyone.id).map((r) => r.name).join(', ') || 'None'
          : 'Unknown';

        const departures = await ctx.client.channels.fetch(ctx.config.channels.departures).catch(() => null);
        if (departures && departures.isTextBased()) {
          await departures
            .send({
              embeds: [
                createEmbed(ctx.settings, {
                  title: 'DEPARTURE FROM TOWN',
                  description: `<@${member.id}> (**${member.user.tag}**) has ridden out of West Haven.\nJoined: ${joinedAt}`,
                  colorKey: 'dust',
                }),
              ],
            })
            .catch(() => {});
        }

        await ctx.logger.log(
          'leaves',
          {
            title: 'MEMBER LEFT',
            description: `<@${member.id}> (${member.user.tag})\nJoined: ${joinedAt}\nRoles: ${rolesList}`,
            colorKey: 'dust',
          },
          { targetId: member.id, action: 'member_leave' }
        );
      },
    },

    {
      event: Events.GuildMemberUpdate,
      async execute(oldMember, newMember, ctx) {
        if (newMember.guild.id !== ctx.config.guildId) return;
        // Booster perks (cosmetic Patron role + thanks in arrivals)
        if (!oldMember.premiumSince && newMember.premiumSince) {
          if (ctx.config.roles.supporter && !newMember.roles.cache.has(ctx.config.roles.supporter)) {
            await newMember.roles.add(ctx.config.roles.supporter, 'Server Booster perk').catch(() => {});
          }
          const arrivals = await ctx.client.channels.fetch(ctx.config.channels.arrivals).catch(() => null);
          if (arrivals && arrivals.isTextBased()) {
            await arrivals
              .send({
                embeds: [
                  createEmbed(ctx.settings, {
                    title: 'A GENEROUS PATRON!',
                    description: `Thank you <@${newMember.id}> for boosting West Haven! You have been granted the **Patron** badge.`,
                    colorKey: 'gold',
                  }),
                ],
              })
              .catch(() => {});
          }
        }
      },
    },
  ],
};
