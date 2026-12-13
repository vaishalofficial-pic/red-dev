/**
 * ============================================================================
 * RDR 1899 Clean & Spacious Embed UI Helper
 * ============================================================================
 * - Zero ASCII divider lines (no wrapping on mobile)
 * - Short author ("The Telegraph") & clean footer ("West Haven · 1899")
 * - Generous whitespace between sections & responsive 2-column max fields
 * ============================================================================
 */

'use strict';

const { EmbedBuilder } = require('discord.js');

let _client = null;
let _settings = null;

function initEmbeds(client, settings) {
  _client = client;
  _settings = settings;
}

function resolveColor(settings, colorKey = 'parchment') {
  const s = settings || _settings;
  const aliases = {
    primary: 'parchment',
    success: 'sage',
    danger: 'blood_red',
    warning: 'gold',
    info: 'parchment',
  };
  const key = aliases[colorKey] || colorKey;
  return s?.colors?.[key] || '#E8D9B5';
}

function emoji(key, fallback = '') {
  return _settings?.emojis?.[key] || fallback;
}

const DIVIDER = '';

function kvLine(label, value) {
  return `**${label}:** ${value}`;
}

function section(heading, body) {
  return `**${heading}**\n\n${body}`;
}

function normalizeFields(fields = []) {
  if (!Array.isArray(fields) || fields.length === 0) return [];
  return fields.map((f) => {
    const valStr = String(f.value ?? '—');
    const useInline = Boolean(f.inline) && valStr.length <= 28 && !valStr.includes('\n');
    return {
      name: String(f.name || '\u200B'),
      value: valStr,
      inline: useInline,
    };
  });
}

function createEmbed(
  settings,
  { title, description, colorKey = 'parchment', fields, footer, imageType, thumbnailUrl, imageUrl } = {}
) {
  const s = settings || _settings;
  const embed = new EmbedBuilder().setColor(resolveColor(s, colorKey)).setTimestamp();

  if (_client?.user) {
    embed.setAuthor({
      name: s?.botName || 'The Telegraph',
      iconURL: _client.user.displayAvatarURL(),
    });
  } else {
    embed.setAuthor({ name: s?.botName || 'The Telegraph' });
  }

  if (title) embed.setTitle(String(title));

  if (description) {
    embed.setDescription(String(description));
  }

  const normalized = normalizeFields(fields);
  if (normalized.length > 0) {
    embed.addFields(normalized);
  }

  const imgCfg = imageType ? s?.images?.[imageType] : null;
  if (thumbnailUrl || imgCfg?.thumbnail) embed.setThumbnail(thumbnailUrl || imgCfg.thumbnail);
  if (imageUrl || imgCfg?.image) embed.setImage(imageUrl || imgCfg.image);

  embed.setFooter(
    footer
      ? typeof footer === 'string'
        ? { text: footer }
        : footer
      : { text: `${s?.serverName || 'West Haven'} · 1899` }
  );

  return embed;
}

function notifyEmbed(settings, { title, summary, details, nextSteps, colorKey = 'parchment', fields = [] } = {}) {
  const outFields = [...fields];
  if (details) {
    outFields.push({ name: '\u200B', value: details, inline: false });
  }
  if (nextSteps) {
    outFields.push({ name: 'Next Steps', value: nextSteps, inline: false });
  }

  return createEmbed(settings, {
    title,
    description: summary || undefined,
    colorKey,
    fields: outFields,
  });
}

function successEmbed(settings, title, description, extra = {}) {
  return createEmbed(settings, { title, description, colorKey: 'sage', ...extra });
}

function errorEmbed(settings, title, description, extra = {}) {
  return createEmbed(settings, { title, description, colorKey: 'blood_red', ...extra });
}

function warnEmbed(settings, title, description, extra = {}) {
  return createEmbed(settings, { title, description, colorKey: 'gold', ...extra });
}

function infoEmbed(settings, title, description, extra = {}) {
  return createEmbed(settings, { title, description, colorKey: 'parchment', ...extra });
}

module.exports = {
  initEmbeds,
  emoji,
  DIVIDER,
  kvLine,
  section,
  createEmbed,
  notifyEmbed,
  successEmbed,
  errorEmbed,
  warnEmbed,
  infoEmbed,
};
