/**
 * ============================================================================
 * Server-Side Permission Helpers
 * ============================================================================
 * All role keys and groups come from config.json + settings.json.
 * Every command, button, select menu, and modal MUST verify permissions here.
 * ============================================================================
 */

'use strict';

let _config = null;
let _settings = null;

function initPermissions(config, settings) {
  _config = config;
  _settings = settings;
}

function ensureInit() {
  if (!_config || !_settings) {
    throw new Error('Permissions module not initialized. Call initPermissions(config, settings) first.');
  }
}

/**
 * Check if a GuildMember has a specific role by its config key (e.g. 'lawman').
 */
function hasRole(member, roleKey) {
  ensureInit();
  if (!member || !member.roles || !member.roles.cache) return false;
  const roleId = _config.roles?.[roleKey];
  if (!roleId) return false;
  return member.roles.cache.has(roleId);
}

/**
 * Check if a GuildMember has ANY role in the provided list of role keys.
 */
function hasAnyRole(member, roleKeys = []) {
  ensureInit();
  if (!member || !Array.isArray(roleKeys)) return false;
  return roleKeys.some((key) => hasRole(member, key));
}

/**
 * Check if a GuildMember belongs to a named role group in settings.json.
 */
function inGroup(member, groupKey) {
  ensureInit();
  const keys = _settings.roleGroups?.[groupKey] || [];
  return hasAnyRole(member, keys);
}

function isStaff(member) {
  if (!member) return false;
  if (member.guild && member.id === member.guild.ownerId) return true;
  return inGroup(member, 'staff');
}

function isAdmin(member) {
  if (!member) return false;
  if (member.guild && member.id === member.guild.ownerId) return true;
  return inGroup(member, 'admins');
}

function isHeadAdmin(member) {
  if (!member) return false;
  if (member.guild && member.id === member.guild.ownerId) return true;
  return inGroup(member, 'headAdmins');
}

function isPlayer(member) {
  return inGroup(member, 'players');
}

function isTraineeOnly(member) {
  if (!member) return false;
  return hasRole(member, 'staff_trainee') && !hasAnyRole(member, ['support', 'moderator', 'admin', 'head_admin', 'owner']);
}

/**
 * Check if a GuildMember can handle a specific ticket type (from settings.ticketTypes).
 */
function canHandleTicketType(member, ticketType) {
  ensureInit();
  if (!member) return false;
  if (member.guild && member.id === member.guild.ownerId) return true;
  const spec = _settings.ticketTypes?.[ticketType];
  if (!spec || !Array.isArray(spec.handlingRoles)) return false;
  return hasAnyRole(member, spec.handlingRoles);
}

module.exports = {
  initPermissions,
  hasRole,
  hasAnyRole,
  inGroup,
  isStaff,
  isAdmin,
  isHeadAdmin,
  isPlayer,
  isTraineeOnly,
  canHandleTicketType,
};
