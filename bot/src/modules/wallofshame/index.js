/**
 * ============================================================================
 * Stage 5 — Wall of Shame (🪢-wall-of-shame)
 * ============================================================================
 * Posts wanted-poster embeds for bans, kicks, and warnings (public reason only).
 * Never exposes staff names, internal notes, reporters, or ticket numbers.
 * ============================================================================
 */

'use strict';

const cron = require('node-cron');
const { createEmbed } = require('../../utils/embeds');

function formatIST(dateVal) {
  return new Date(dateVal || Date.now()).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';
}

async function resolveCharacterName(pool, discordId, citizenid) {
  try {
    let cid = citizenid;
    if (!cid && discordId) {
      const [links] = await pool.query('SELECT citizenid FROM wh_player_links WHERE discord_id = ? LIMIT 1', [discordId]);
      cid = links[0]?.citizenid;
    }
    if (cid) {
      const [rows] = await pool.query('SELECT charinfo FROM players WHERE citizenid = ? LIMIT 1', [cid]);
      if (rows[0]?.charinfo) {
        const ci = typeof rows[0].charinfo === 'string' ? JSON.parse(rows[0].charinfo) : rows[0].charinfo;
        const full = `${ci?.firstname || ''} ${ci?.lastname || ''}`.trim();
        if (full) return full;
      }
    }
  } catch {
    // ignore if players table unavailable
  }
  return null;
}

async function postWantedPoster(ctx, modRow) {
  if (!modRow || modRow.is_private) return;
  if (!ctx.settings.wallOfShame?.postActions?.[modRow.action]) return;

  const ch = await ctx.client.channels.fetch(ctx.config.channels.wall_of_shame).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const metaMap = {
    ban: { title: '🪢 BANISHED FROM WEST HAVEN', colorKey: 'blood_red' },
    kick: { title: '👢 RUN OUT OF TOWN', colorKey: 'leather' },
    warn: { title: '⚠️ FINAL NOTICE FROM THE MARSHAL', colorKey: 'gold' },
  };
  const meta = metaMap[modRow.action];
  if (!meta) return;

  const charName = await resolveCharacterName(ctx.pool, modRow.target_discord_id, modRow.target_citizenid);
  const playerVal = [
    modRow.target_discord_id ? `<@${modRow.target_discord_id}>` : null,
    charName ? `(${charName})` : modRow.target_citizenid ? `(\`${modRow.target_citizenid}\`)` : null,
  ]
    .filter(Boolean)
    .join(' ') || 'Unknown Outlaw';

  const sentence =
    modRow.action === 'ban'
      ? modRow.duration_minutes
        ? `${Math.round(modRow.duration_minutes / 60)}h (${modRow.duration_minutes}m)`
        : 'Permanent'
      : modRow.action.toUpperCase();

  const embed = createEmbed(ctx.settings, {
    title: meta.title,
    colorKey: meta.colorKey,
    imageType: 'wantedPoster',
    fields: [
      { name: 'Outlaw', value: playerVal, inline: true },
      { name: 'Case', value: modRow.case_number || `MOD-${modRow.id}`, inline: true },
      { name: 'Sentence', value: sentence, inline: true },
      { name: 'Offence', value: (modRow.public_reason || modRow.reason || 'Breach of town law').slice(0, 1024), inline: false },
      { name: 'Date', value: formatIST(modRow.created_at), inline: true },
    ],
  });

  const msg = await ch.send({ embeds: [embed] }).catch(() => null);
  if (msg) {
    await ctx.pool.query('UPDATE wh_moderation SET wall_message_id = ? WHERE id = ?', [msg.id, modRow.id]);
  }
}

async function pardonPoster(ctx, modRow) {
  if (!modRow?.wall_message_id) return;
  const ch = await ctx.client.channels.fetch(ctx.config.channels.wall_of_shame).catch(() => null);
  if (!ch || !ch.isTextBased()) return;

  const msg = await ch.messages.fetch(modRow.wall_message_id).catch(() => null);
  if (!msg) return;

  const oldEmbed = msg.embeds[0];
  const pardoned = createEmbed(ctx.settings, {
    title: '🕊️ PARDONED',
    colorKey: 'sage',
    fields: oldEmbed?.fields || [],
  });
  await msg.edit({ embeds: [pardoned] }).catch(() => {});
}

module.exports = {
  name: 'wallofshame',
  postWantedPoster,
  pardonPoster,

  async init(ctx) {
    ctx.wallOfShame = { postWantedPoster, pardonPoster };

    // Remove warnings from Wall of Shame after 30 days
    cron.schedule('0 * * * *', async () => {
      if (!ctx.client.isReady()) return;
      try {
        const days = ctx.settings.wallOfShame?.warningExpireDays || 30;
        const [expired] = await ctx.pool.query(
          `SELECT id, wall_message_id FROM wh_moderation
           WHERE action = 'warn' AND wall_message_id IS NOT NULL
             AND created_at <= DATE_SUB(NOW(), INTERVAL ? DAY)`,
          [days]
        );
        if (expired.length === 0) return;
        const ch = await ctx.client.channels.fetch(ctx.config.channels.wall_of_shame).catch(() => null);
        for (const row of expired) {
          if (ch && ch.isTextBased()) {
            const msg = await ch.messages.fetch(row.wall_message_id).catch(() => null);
            if (msg) await msg.delete().catch(() => {});
          }
          await ctx.pool.query('UPDATE wh_moderation SET wall_message_id = NULL WHERE id = ?', [row.id]);
        }
      } catch (err) {
        console.error('[WallOfShame Cron] Error:', err.message);
      }
    });
  },
};
