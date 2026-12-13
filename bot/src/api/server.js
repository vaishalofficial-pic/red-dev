/**
 * ============================================================================
 * Express HTTP Bridge API
 * ============================================================================
 * Listens on a configurable host/port for requests from `wh-bridge` (Lua)
 * and maintenance scripts (e.g. backups).
 * Every route requires the `X-WH-Secret` header.
 * ============================================================================
 */

'use strict';

const crypto = require('crypto');
const express = require('express');

function timingSafeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createApiServer(ctx) {
  const secret = process.env.WH_BRIDGE_SECRET;
  if (!secret || secret === 'replace_with_long_random_secret_string') {
    throw new Error('WH_BRIDGE_SECRET is missing or still set to the placeholder in .env');
  }

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Require X-WH-Secret on EVERY route
  app.use((req, res, next) => {
    const provided = req.get('X-WH-Secret');
    if (!timingSafeMatch(provided, secret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    return next();
  });

  // Health check route
  app.get('/health', async (_req, res) => {
    let dbOk = false;
    try {
      await ctx.pool.query('SELECT 1');
      dbOk = true;
    } catch {
      dbOk = false;
    }

    res.status(dbOk ? 200 : 503).json({
      ok: dbOk && ctx.client.isReady(),
      botReady: ctx.client.isReady(),
      db: dbOk ? 'ok' : 'error',
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  // Allow loaded modules to mount routes
  for (const mod of ctx.modules) {
    if (typeof mod.registerRoutes === 'function') {
      mod.registerRoutes(app, ctx);
    }
  }

  // 404 fallback
  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Not found' });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[API] Unhandled route error:', err);
    res.status(500).json({ ok: false, error: 'Internal server error' });
  });

  return app;
}

function startApiServer(ctx) {
  const app = createApiServer(ctx);
  const host = process.env.API_HOST || '127.0.0.1';
  const port = Number(process.env.API_PORT || 3001);

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      console.log(`🌐 Bridge API listening on http://${host}:${port}`);
      resolve(server);
    });
    server.on('error', reject);
  });
}

module.exports = { createApiServer, startApiServer };
