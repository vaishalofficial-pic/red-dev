/**
 * ============================================================================
 * West Haven — "The Telegraph" Discord Bot Entrypoint (Stage 2+)
 * ============================================================================
 * Loads config.json, settings.json, MariaDB pool, migrations, modules,
 * interaction router, logger, and the Express bridge API.
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { Client, Events, GatewayIntentBits } = require('discord.js');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { createPool, testConnection } = require('./db/pool');
const { runMigrations } = require('./db/migrate');
const { InteractionRouter } = require('./core/router');
const { startApiServer } = require('./api/server');
const perms = require('./utils/permissions');
const logger = require('./utils/logger');
const { initI18n } = require('./utils/i18n');
const { initEmbeds } = require('./utils/embeds');

function loadJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing ${label} at ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadModules() {
  const modulesDir = path.join(__dirname, 'modules');
  if (!fs.existsSync(modulesDir)) return [];

  const loaded = [];
  for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const indexPath = path.join(modulesDir, entry.name, 'index.js');
    if (!fs.existsSync(indexPath)) continue;

    const mod = require(indexPath);
    loaded.push({ name: mod.name || entry.name, ...mod });
  }
  return loaded;
}

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!token || !clientId) {
    throw new Error('Missing DISCORD_TOKEN or DISCORD_CLIENT_ID in bot/.env');
  }

  const config = loadJson(path.join(__dirname, 'config/config.json'), 'config.json (run Stage 1 setup first)');
  const settings = loadJson(path.join(__dirname, 'config/settings.json'), 'settings.json');

  // Initialize permissions & i18n helpers
  perms.initPermissions(config, settings);
  initI18n(config);

  // Ensure database & migrations are applied before opening runtime pool
  await runMigrations();
  const pool = createPool();
  await testConnection(pool);
  console.log('🗄️  Connected to MariaDB.');

  // Initialize Discord client
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.DirectMessages,
      GatewayIntentBits.MessageContent,
    ],
  });
  initEmbeds(client, settings);

  // Load modules & router
  const modules = loadModules();
  const router = new InteractionRouter();
  for (const mod of modules) {
    router.registerModule(mod);
    console.log(`🧩 Loaded module: ${mod.name}`);
  }

  const ctx = {
    client,
    pool,
    config,
    settings,
    perms,
    logger,
    router,
    modules,
  };

  // Initialize queued Discord + DB logger
  logger.initLogger({ client, pool, config, settings });

  // Attach interaction router & module Discord events
  router.attach(client, ctx);
  for (const mod of modules) {
    if (Array.isArray(mod.events)) {
      for (const ev of mod.events) {
        if (!ev?.event || typeof ev.execute !== 'function') continue;
        const handler = (...args) =>
          Promise.resolve(ev.execute(...args, ctx)).catch((err) => {
            console.error(`[Event:${mod.name}:${ev.event}] Error:`, err);
          });
        if (ev.once) client.once(ev.event, handler);
        else client.on(ev.event, handler);
      }
    }
  }

  // Graceful Discord client error handling
  client.on(Events.Error, (err) => {
    console.error('[Discord Client] Error:', err);
  });

  let apiServer = null;

  client.once(Events.ClientReady, async () => {
    console.log(`🤠 ${settings.botName} online as ${client.user.tag}`);

    try {
      await router.deployGuildCommands({
        token,
        clientId,
        guildId: config.guildId,
      });
    } catch (err) {
      console.error('❌ Failed to deploy slash commands:', err);
    }

    for (const mod of modules) {
      if (typeof mod.init === 'function') {
        try {
          await mod.init(ctx);
        } catch (err) {
          console.error(`❌ Module init failed (${mod.name}):`, err);
        }
      }
    }

    try {
      apiServer = await startApiServer(ctx);
    } catch (err) {
      console.error('❌ Failed to start Bridge API:', err);
    }
  });

  // Process-level safety nets — never crash on a single unhandled error
  process.on('unhandledRejection', (reason) => {
    console.error('[Process] Unhandled Rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[Process] Uncaught Exception:', err);
  });

  // Graceful shutdown
  const shutdown = async (signal) => {
    console.log(`\n🛑 Received ${signal}, shutting down cleanly...`);
    logger.stopLogger();
    await logger.flush().catch(() => {});
    if (apiServer) {
      await new Promise((res) => apiServer.close(res));
    }
    client.destroy();
    await pool.end().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await client.login(token);
}

main().catch((err) => {
  console.error('❌ Fatal startup error:', err);
  process.exit(1);
});
