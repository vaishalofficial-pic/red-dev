/**
 * ============================================================================
 * Internationalization Helper (en / ta / ml)
 * ============================================================================
 * Resolves user language from their Discord language role (English / தமிழ் / മലയാളം),
 * falling back to English when a key is missing.
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');

const locales = {};
let _config = null;

function initI18n(config) {
  _config = config;
  const dir = path.resolve(__dirname, '../locales');
  for (const lang of ['en', 'ta', 'ml']) {
    const file = path.join(dir, `${lang}.json`);
    if (fs.existsSync(file)) {
      locales[lang] = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  }
}

function getUserLang(memberOrLang) {
  if (typeof memberOrLang === 'string' && locales[memberOrLang]) {
    return memberOrLang;
  }
  if (memberOrLang && memberOrLang.roles && memberOrLang.roles.cache && _config?.roles) {
    if (_config.roles.lang_ta && memberOrLang.roles.cache.has(_config.roles.lang_ta)) return 'ta';
    if (_config.roles.lang_ml && memberOrLang.roles.cache.has(_config.roles.lang_ml)) return 'ml';
  }
  return 'en';
}

function lookup(obj, dotKey) {
  return dotKey.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function t(memberOrLang, key, vars = {}) {
  const lang = getUserLang(memberOrLang);
  let text = lookup(locales[lang], key) ?? lookup(locales.en, key) ?? key;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return text;
}

module.exports = { initI18n, getUserLang, t };
