/**
 * ============================================================================
 * Queued / Batched Logger (Discord Log Channels + MariaDB wh_logs)
 * ============================================================================
 * Respects Discord rate limits by batching up to 10 embeds per message on a
 * configurable interval, while persisting every log event to `wh_logs`.
 * ============================================================================
 */

'use strict';

const { EmbedBuilder } = require('discord.js');
const { createEmbed } = require('./embeds');

let _client = null;
let _pool = null;
let _config = null;
let _settings = null;
let _flushTimer = null;
let _flushing = false;

// Map<channelId, EmbedBuilder[]>
const _queues = new Map();

function initLogger({ client, pool, config, settings }) {
  _client = client;
  _pool = pool;
  _config = config;
  _settings = settings;

  const intervalMs = settings?.logging?.flushIntervalMs || 2500;
  if (_flushTimer) clearInterval(_flushTimer);
  _flushTimer = setInterval(() => {
    flush().catch((err) => {
      console.error('[Logger] Periodic flush error:', err.message);
    });
  }, intervalMs);
  // Don't keep the event loop alive solely for the flush timer on exit
  if (_flushTimer.unref) _flushTimer.unref();
}

function resolveChannelKey(category) {
  return _settings?.logging?.channels?.[category] || category;
}

function normalizeEmbed(embedOrData) {
  if (embedOrData instanceof EmbedBuilder) return embedOrData;
  return createEmbed(_settings, {
    title: embedOrData.title,
    description: embedOrData.description,
    colorKey: embedOrData.colorKey || 'info',
    fields: embedOrData.fields,
  });
}

/**
 * Queue a log embed for a category and record the event in `wh_logs`.
 *
 * @param {string} category - e.g. 'moderation', 'applications', 'tickets', 'admin'
 * @param {EmbedBuilder|object} embedOrData - Discord embed or { title, description, fields, colorKey }
 * @param {object} [meta] - Optional DB metadata { actorId, targetId, action, summary, details }
 */
async function log(category, embedOrData, meta = {}) {
  const channelKey = resolveChannelKey(category);
  const channelId = _config?.channels?.[channelKey] || null;
  const embed = normalizeEmbed(embedOrData);

  if (channelId) {
    if (!_queues.has(channelId)) _queues.set(channelId, []);
    _queues.get(channelId).push(embed);
  } else {
    console.warn(`[Logger] No channel configured for category "${category}" (key "${channelKey}").`);
  }

  // Persist to MariaDB wh_logs (best-effort, never crashes caller)
  if (_pool) {
    const jsonEmbed = embed.toJSON();
    const action = meta.action || category;
    const summary = (meta.summary || jsonEmbed.title || jsonEmbed.description || action).slice(0, 512);
    const details = meta.details ? JSON.stringify(meta.details) : null;

    try {
      await _pool.query(
        `INSERT INTO wh_logs (category, channel_key, actor_id, target_id, action, summary, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          category.slice(0, 32),
          channelKey ? channelKey.slice(0, 64) : null,
          meta.actorId ? String(meta.actorId).slice(0, 64) : null,
          meta.targetId ? String(meta.targetId).slice(0, 64) : null,
          String(action).slice(0, 64),
          summary,
          details,
        ]
      );
    } catch (dbErr) {
      console.error(`[Logger] Failed to insert wh_logs (${category}):`, dbErr.message);
    }
  }
}

/**
 * Flush all queued embeds to their respective Discord channels.
 */
async function flush() {
  if (_flushing || !_client || !_client.isReady()) return;
  _flushing = true;

  const maxBatch = Math.min(_settings?.logging?.maxBatchSize || 10, 10);

  try {
    for (const [channelId, queue] of _queues.entries()) {
      if (queue.length === 0) continue;

      let channel = _client.channels.cache.get(channelId);
      if (!channel) {
        try {
          channel = await _client.channels.fetch(channelId);
        } catch (err) {
          console.error(`[Logger] Could not fetch channel ${channelId}:`, err.message);
          queue.length = 0; // Drop undeliverable batch to prevent unbounded memory growth
          continue;
        }
      }

      if (!channel || !channel.isTextBased()) {
        queue.length = 0;
        continue;
      }

      while (queue.length > 0) {
        const batch = queue.splice(0, maxBatch);
        try {
          await channel.send({ embeds: batch });
        } catch (sendErr) {
          console.error(`[Logger] Failed sending log batch to ${channelId}:`, sendErr.message);
          break;
        }
      }
    }
  } finally {
    _flushing = false;
  }
}

function stopLogger() {
  if (_flushTimer) {
    clearInterval(_flushTimer);
    _flushTimer = null;
  }
}

module.exports = {
  initLogger,
  log,
  flush,
  stopLogger,
};
