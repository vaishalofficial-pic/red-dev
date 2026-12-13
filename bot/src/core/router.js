/**
 * ============================================================================
 * Interaction & Slash Command Router
 * ============================================================================
 * Collects commands, buttons, select menus, and modals from modules,
 * deploys guild slash commands, and dispatches interactions with
 * centralized error handling.
 * ============================================================================
 */

'use strict';

const { Events, MessageFlags, REST, Routes } = require('discord.js');
const { errorEmbed } = require('../utils/embeds');

class InteractionRouter {
  constructor() {
    this.commands = new Map();
    this.buttons = [];
    this.selectMenus = [];
    this.modals = [];
  }

  registerModule(mod) {
    if (Array.isArray(mod.commands)) {
      for (const cmd of mod.commands) {
        if (!cmd?.data?.name || typeof cmd.execute !== 'function') continue;
        this.commands.set(cmd.data.name, cmd);
      }
    }

    if (Array.isArray(mod.buttons)) {
      for (const btn of mod.buttons) {
        if ((!btn?.customId && !btn?.prefix) || typeof btn.execute !== 'function') continue;
        this.buttons.push(btn);
      }
    }

    if (Array.isArray(mod.selectMenus)) {
      for (const sel of mod.selectMenus) {
        if ((!sel?.customId && !sel?.prefix) || typeof sel.execute !== 'function') continue;
        this.selectMenus.push(sel);
      }
    }

    if (Array.isArray(mod.modals)) {
      for (const modal of mod.modals) {
        if ((!modal?.customId && !modal?.prefix) || typeof modal.execute !== 'function') continue;
        this.modals.push(modal);
      }
    }
  }

  findHandler(list, customId) {
    return (
      list.find((item) => item.customId && item.customId === customId) ||
      list.find((item) => item.prefix && customId.startsWith(item.prefix))
    );
  }

  async deployGuildCommands({ token, clientId, guildId }) {
    const body = Array.from(this.commands.values()).map((c) => c.data.toJSON());
    const rest = new REST({ version: '10' }).setToken(token);
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`📜 Deployed ${body.length} guild slash command(s).`);
  }

  attach(client, ctx) {
    client.on(Events.InteractionCreate, async (interaction) => {
      try {
        if (interaction.isChatInputCommand()) {
          const handler = this.commands.get(interaction.commandName);
          if (!handler) {
            return await interaction.reply({
              embeds: [errorEmbed(ctx.settings, 'Unknown Command', 'This command is not currently registered.')],
              flags: MessageFlags.Ephemeral,
            });
          }
          await handler.execute(interaction, ctx);
          return;
        }

        if (interaction.isButton()) {
          const handler = this.findHandler(this.buttons, interaction.customId);
          if (!handler) return;
          await handler.execute(interaction, ctx);
          return;
        }

        if (interaction.isAnySelectMenu()) {
          const handler = this.findHandler(this.selectMenus, interaction.customId);
          if (!handler) return;
          await handler.execute(interaction, ctx);
          return;
        }

        if (interaction.isModalSubmit()) {
          const handler = this.findHandler(this.modals, interaction.customId);
          if (!handler) return;
          await handler.execute(interaction, ctx);
          return;
        }
      } catch (err) {
        console.error('[Router] Interaction error:', err);
        const embed = errorEmbed(
          ctx.settings,
          'Something Went Wrong',
          'An unexpected error occurred while processing that action. Staff have been notified in the logs.'
        );
        try {
          if (interaction.deferred || interaction.replied) {
            await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral });
          } else {
            await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
          }
        } catch (replyErr) {
          console.error('[Router] Failed sending error reply:', replyErr.message);
        }
      }
    });
  }
}

module.exports = { InteractionRouter };
