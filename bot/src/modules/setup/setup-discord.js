/**
 * ============================================================================
 * West Haven — "The Telegraph" Discord Server Setup Script (Stage 1)
 * ============================================================================
 * Safe-to-rerun script that builds the complete RDR 1899 West Haven Discord
 * structure on an empty server, or adds missing roles/categories/channels to
 * an existing one.
 *
 * Flags:
 *   DRY_RUN=true / --dry-run   Preview changes without modifying Discord
 *   --rename                   Rename existing items by config.json IDs to match STRUCTURE
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const {
  Client,
  Events,
  GatewayIntentBits,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');

require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const DRY_RUN = process.env.DRY_RUN === 'true' || process.argv.includes('--dry-run');
const RENAME_MODE = process.argv.includes('--rename');

// ============================================================================
// STRUCTURE — All role, category, channel names & rules in one place
// ============================================================================
const STRUCTURE = {
  roles: [
    // STAFF
    { key: 'owner', name: 'Owner', color: '#C9A227', hoist: true, mentionable: false },
    { key: 'head_admin', name: 'Head Admin', color: '#C9A227', hoist: true, mentionable: false },
    { key: 'admin', name: 'Admin', color: '#8B5A2B', hoist: true, mentionable: false },
    { key: 'moderator', name: 'Moderator', color: '#8B5A2B', hoist: true, mentionable: false },
    { key: 'support', name: 'Support', color: '#A89B7C', hoist: true, mentionable: false },
    { key: 'staff_trainee', name: 'Staff Trainee', color: '#A89B7C', hoist: true, mentionable: false },
    { key: 'developer', name: 'Developer', color: '#8B5A2B', hoist: true, mentionable: false },
    { key: 'event_team', name: 'Event Team', color: '#C9A227', hoist: true, mentionable: false },
    { key: 'on_loa', name: 'On Leave', color: '#A89B7C', hoist: false, mentionable: false },

    // ROLEPLAY
    { key: 'lawman', name: 'Lawman', color: '#C9A227', hoist: true, mentionable: true },
    { key: 'doctor', name: 'Doctor', color: '#F2EDE4', hoist: true, mentionable: true },
    { key: 'business_owner', name: 'Business Owner', color: '#8B5A2B', hoist: false, mentionable: false },
    { key: 'gang_leader', name: 'Gang Leader', color: '#8B5A2B', hoist: false, mentionable: false },
    { key: 'newspaper_writer', name: 'Newspaper Writer', color: '#E8D9B5', hoist: false, mentionable: false },
    { key: 'streamer', name: 'Streamer', color: '#5B3A6B', hoist: false, mentionable: false },
    { key: 'supporter', name: 'Patron', color: '#5B3A6B', hoist: false, mentionable: false },

    // ACCESS
    { key: 'whitelisted', name: 'Settler', color: '#E8D9B5', hoist: false, mentionable: false },
    { key: 'applicant', name: 'Drifter', color: '#A89B7C', hoist: false, mentionable: false },
    { key: 'age_verified', name: 'Of Age', color: '#A89B7C', hoist: false, mentionable: false },
    { key: 'unverified', name: 'Stranger', color: '#808080', hoist: false, mentionable: false },
    { key: 'no_telegrams', name: 'No Telegrams', color: '#2B2118', hoist: false, mentionable: false },

    // LANGUAGE
    { key: 'lang_en', name: 'English', color: '#E8D9B5', hoist: false, mentionable: false },
    { key: 'lang_ta', name: 'தமிழ்', color: '#E8D9B5', hoist: false, mentionable: false },
    { key: 'lang_ml', name: 'മലയാളം', color: '#E8D9B5', hoist: false, mentionable: false },

    // NOTIFICATIONS
    { key: 'ping_announcements', name: 'Town Crier Pings', color: '#A89B7C', hoist: false, mentionable: true },
    { key: 'ping_events', name: 'Event Pings', color: '#A89B7C', hoist: false, mentionable: true },
    { key: 'ping_status', name: 'Server Status Pings', color: '#A89B7C', hoist: false, mentionable: true },
    { key: 'ping_streams', name: 'Stream Pings', color: '#A89B7C', hoist: false, mentionable: true },
  ],

  groups: {
    staff: ['owner', 'head_admin', 'admin', 'moderator', 'support', 'staff_trainee'],
    admins: ['owner', 'head_admin', 'admin'],
    players: [
      'owner',
      'head_admin',
      'admin',
      'moderator',
      'support',
      'staff_trainee',
      'developer',
      'event_team',
      'on_loa',
      'lawman',
      'doctor',
      'business_owner',
      'gang_leader',
      'newspaper_writer',
      'streamer',
      'supporter',
      'whitelisted',
    ],
  },

  afk: {
    channelKey: 'afk',
    timeoutSeconds: 900, // Closest valid Discord AFK timeout to 10 min (60, 300, 900, 1800, 3600)
  },

  categories: [
    {
      key: 'welcome',
      name: '🤠 WELCOME TO WEST HAVEN',
      access: 'everyone',
      readOnlyExcept: ['staff', 'bot'],
      channels: [
        { key: 'arrivals', name: '👋-arrivals', type: 'text' },
        { key: 'departures', name: '🚪-departures', type: 'text' },
        { key: 'rules', name: '📜-rules', type: 'text' },
        { key: 'how_to_join', name: '🗺️-how-to-join', type: 'text' },
        { key: 'apply', name: '🐎-apply-for-entry', type: 'text' },
        { key: 'faq', name: '❓-frequently-asked', type: 'text' },
        { key: 'interview_room', name: '🪑 Interview Room', type: 'voice', userLimit: 4, customRule: 'interview_room' },
      ],
    },
    {
      key: 'applications_office',
      name: '📝 APPLICATIONS OFFICE',
      access: ['staff'],
      channels: [],
    },
    {
      key: 'town_library',
      name: '📖 TOWN LIBRARY',
      access: ['players', 'staff'],
      readOnlyExcept: ['staff', 'bot'],
      channels: [
        { key: 'lore', name: '📖-lore-of-west-haven', type: 'text' },
        { key: 'guides', name: '📚-guides', type: 'text' },
        { key: 'map', name: '🗺️-map-and-locations', type: 'text' },
        { key: 'rp_rules', name: '⚖️-roleplay-rules', type: 'text' },
      ],
    },
    {
      key: 'town_square',
      name: '🏘️ TOWN SQUARE',
      access: ['players', 'staff'],
      channels: [
        { key: 'announcements', name: '📯-town-crier', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'events', name: '🎯-events', type: 'text', readOnlyExcept: ['staff', 'event_team', 'bot'] },
        { key: 'changelog', name: '📰-gazette', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'server_status', name: '🚂-server-status', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'wall_of_shame', name: '🪢-wall-of-shame', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'leaderboard', name: '🏆-town-leaderboard', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'general', name: '🍺-saloon', type: 'text' },
        { key: 'media', name: '📷-photographs', type: 'text' },
        { key: 'clips', name: '🎞️-moving-pictures', type: 'text' },
        { key: 'streams', name: '🎥-traveling-shows', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'suggestions', name: '📮-suggestion-box', type: 'text' },
        { key: 'polls', name: '🗳️-town-vote', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'giveaways', name: '🎁-raffles', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'looking_for_rp', name: '🤝-looking-for-rp', type: 'text' },
        { key: 'player_count', name: 'Players: 0/64', type: 'voice', customRule: 'locked_counter' },
        { key: 'population_count', name: 'Population: 0', type: 'voice', customRule: 'locked_counter' },
        { key: 'saloon_table_1', name: '🍺 Saloon Table 1', type: 'voice', userLimit: 6 },
        { key: 'saloon_table_2', name: '🍺 Saloon Table 2', type: 'voice', userLimit: 6 },
        { key: 'campfire_public', name: '🔥 Public Campfire', type: 'voice' },
        { key: 'music_hall', name: '🎻 Music Hall', type: 'voice' },
        { key: 'afk', name: '💤 Sleeping Under the Stars', type: 'voice' },
      ],
    },
    {
      key: 'town_hall_cat',
      name: '🏛️ TOWN HALL',
      access: ['players', 'staff'],
      channels: [
        { key: 'town_hall_notices', name: '📋-town-hall-notices', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'town_hall_questions', name: '❓-questions-for-the-council', type: 'text' },
        { key: 'town_hall', name: '🏛️ Town Hall Meeting', type: 'stage', customRule: 'town_hall_stage' },
      ],
    },
    {
      key: 'frontier',
      name: '🌄 THE FRONTIER',
      access: ['players', 'staff'],
      channels: [
        { key: 'town_news', name: '🗞️-the-newspaper', type: 'text', readOnlyExcept: ['newspaper_writer', 'staff', 'bot'] },
        { key: 'news_submissions', name: '✒️-newspaper-submissions', type: 'text' },
        { key: 'bounty_board', name: '🔫-bounty-board', type: 'text', readOnlyExcept: ['lawman', 'staff', 'bot'] },
        { key: 'wanted_posters', name: '📜-wanted-posters', type: 'text', readOnlyExcept: ['lawman', 'staff', 'bot'] },
        { key: 'obituaries', name: '⚰️-obituaries', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'character_registry', name: '📇-character-registry', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'business_registry', name: '📒-business-registry', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'gang_registry', name: '🔥-known-gangs', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'classifieds', name: '🪧-classifieds', type: 'text' },
      ],
    },
    {
      key: 'sheriffs_office',
      name: "⭐ SHERIFF'S OFFICE",
      access: ['lawman', 'staff'],
      channels: [
        { key: 'law_general', name: '⭐-sheriffs-office', type: 'text' },
        { key: 'law_reports', name: '📝-incident-reports', type: 'text' },
        { key: 'law_roster', name: '📋-deputy-roster', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'law_radio', name: '📻 Lawman Radio', type: 'voice' },
        { key: 'law_briefing', name: '🗂️ Briefing Room', type: 'voice' },
        { key: 'law_interrogation', name: '🔒 Interrogation Room', type: 'voice', userLimit: 3 },
      ],
    },
    {
      key: 'doctors_office',
      name: "🩺 DOCTOR'S OFFICE",
      access: ['doctor', 'staff'],
      channels: [
        { key: 'doc_general', name: '🩺-doctors-office', type: 'text' },
        { key: 'doc_records', name: '📝-patient-records', type: 'text' },
        { key: 'doc_roster', name: '📋-doctor-roster', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'doc_radio', name: '📻 Doctor Radio', type: 'voice' },
        { key: 'doc_surgery', name: '🩹 Surgery Room', type: 'voice', userLimit: 4 },
      ],
    },
    {
      key: 'joint_response',
      name: '🚨 JOINT RESPONSE',
      access: ['lawman', 'doctor', 'staff'],
      channels: [
        { key: 'joint_dispatch', name: '📞-telegraph-dispatch', type: 'text' },
        { key: 'joint_voice', name: '📻 Joint Response Radio', type: 'voice' },
      ],
    },
    {
      key: 'businesses',
      name: '🏪 BUSINESSES',
      access: ['players', 'staff'],
      channels: [
        { key: 'business_ads', name: '🪧-advertisements', type: 'text', readOnlyExcept: ['business_owner', 'staff', 'bot'] },
        { key: 'business_owners', name: '💼-business-owners', type: 'text', accessOverride: ['business_owner', 'staff'] },
        { key: 'business_meeting', name: '💼 Business Meeting', type: 'voice', accessOverride: ['business_owner', 'staff'] },
        { key: 'trading_post', name: '🏪 Trading Post', type: 'voice', userLimit: 8 },
      ],
    },
    {
      key: 'camps_and_gangs',
      name: '🔥 CAMPS & GANGS',
      access: ['players', 'staff'],
      channels: [
        { key: 'gang_rules', name: '📜-camp-and-gang-rules', type: 'text', readOnlyExcept: ['staff', 'bot'] },
        { key: 'gang_recruitment', name: '🤠-posse-recruitment', type: 'text' },
        { key: 'gang_leaders', name: '🔥-gang-leaders', type: 'text', accessOverride: ['gang_leader', 'staff'] },
        { key: 'campfire_1', name: '🔥 Campfire 1', type: 'voice', userLimit: 8 },
        { key: 'campfire_2', name: '🔥 Campfire 2', type: 'voice', userLimit: 8 },
        { key: 'campfire_3', name: '🔥 Campfire 3', type: 'voice', userLimit: 8 },
        { key: 'gang_meeting', name: '🔥 Gang Leaders Meeting', type: 'voice', accessOverride: ['gang_leader', 'staff'] },
      ],
    },
    {
      key: 'telegraph_office',
      name: '☎️ TELEGRAPH OFFICE',
      access: ['players', 'staff'],
      channels: [
        { key: 'open_ticket', name: '📨-send-a-telegram', type: 'text', readOnlyExcept: ['bot'] },
        { key: 'support_waiting', name: '☎️ Waiting for Help', type: 'voice', customRule: 'no_stream' },
        { key: 'support_room_1', name: '🛎️ Help Desk 1', type: 'voice', customRule: 'staff_move_only' },
        { key: 'support_room_2', name: '🛎️ Help Desk 2', type: 'voice', customRule: 'staff_move_only' },
      ],
    },
    {
      key: 'open_telegrams',
      name: '📂 OPEN TELEGRAMS',
      access: ['staff'],
      channels: [],
    },
    {
      key: 'closed_telegrams',
      name: '🗄️ CLOSED TELEGRAMS',
      access: ['staff'],
      channels: [],
    },
    {
      key: 'staff',
      name: "🔒 MARSHAL'S OFFICE (STAFF)",
      access: ['staff'],
      channels: [
        { key: 'staff_chat', name: 'staff-chat', type: 'text' },
        { key: 'staff_announcements', name: 'staff-announcements', type: 'text', readOnlyExcept: ['admins', 'bot'] },
        { key: 'staff_guide', name: 'staff-guide', type: 'text', readOnlyExcept: ['admins', 'bot'] },
        { key: 'applications', name: 'applications', type: 'text' },
        { key: 'reports', name: 'reports', type: 'text' },
        { key: 'staff_commands', name: 'staff-commands', type: 'text' },
        { key: 'meeting_notes', name: 'meeting-notes', type: 'text' },
        { key: 'loa_requests', name: 'loa-requests', type: 'text' },
        { key: 'staff_training', name: 'staff-training', type: 'text' },
        { key: 'staff_lounge', name: 'Staff Lounge', type: 'voice' },
        { key: 'staff_meeting', name: 'Staff Meeting', type: 'voice' },
        { key: 'staff_on_duty', name: 'On Duty', type: 'voice' },
      ],
    },
    {
      key: 'event_team_cat',
      name: '🎪 EVENT TEAM',
      access: ['event_team', 'staff'],
      channels: [
        { key: 'event_planning', name: 'event-planning', type: 'text' },
        { key: 'event_voice', name: 'Event Planning', type: 'voice' },
      ],
    },
    {
      key: 'admins',
      name: "⚖️ JUDGE'S CHAMBERS (ADMINS)",
      access: ['admins'],
      channels: [
        { key: 'admin_chat', name: 'admin-chat', type: 'text' },
        { key: 'admin_decisions', name: 'admin-decisions', type: 'text' },
        { key: 'staff_applications', name: 'staff-applications', type: 'text' },
        { key: 'ban_appeals', name: 'ban-appeals', type: 'text', accessOverride: ['head_admin', 'owner'] },
        { key: 'admin_office', name: 'Admin Office', type: 'voice' },
        { key: 'owners_office', name: 'Owners Office', type: 'voice', accessOverride: ['owner'] },
      ],
    },
    {
      key: 'logs',
      name: '📒 LEDGERS (LOGS)',
      access: ['admins'],
      readOnlyExcept: ['bot'],
      channels: [
        { key: 'log_joins', name: 'log-joins', type: 'text' },
        { key: 'log_leaves', name: 'log-leaves', type: 'text' },
        { key: 'log_deaths', name: 'log-deaths', type: 'text' },
        { key: 'log_money', name: 'log-money', type: 'text' },
        { key: 'log_items', name: 'log-items', type: 'text' },
        { key: 'log_admin', name: 'log-admin', type: 'text' },
        { key: 'log_moderation', name: 'log-moderation', type: 'text' },
        { key: 'log_anticheat', name: 'log-anticheat', type: 'text' },
        { key: 'log_tickets', name: 'log-tickets', type: 'text' },
        { key: 'log_applications', name: 'log-applications', type: 'text' },
        { key: 'log_voice', name: 'log-voice', type: 'text' },
        { key: 'log_messages', name: 'log-messages', type: 'text' },
        { key: 'log_roles', name: 'log-roles', type: 'text' },
        { key: 'log_safety', name: 'log-safety', type: 'text' },
      ],
    },
    {
      key: 'server',
      name: '🚂 ENGINE ROOM (SERVER)',
      access: ['admins', 'developer'],
      channels: [
        { key: 'server_alerts', name: 'server-alerts', type: 'text' },
        { key: 'server_performance', name: 'server-performance', type: 'text' },
      ],
    },
    {
      key: 'dev',
      name: '🛠️ WORKSHOP (DEV)',
      access: ['developer', 'owner'],
      channels: [
        { key: 'dev_chat', name: 'dev-chat', type: 'text' },
        { key: 'bugs', name: 'bugs', type: 'text' },
        { key: 'todo', name: 'todo', type: 'text' },
        { key: 'dev_workshop', name: 'Dev Workshop', type: 'voice' },
      ],
    },
  ],
};

// ============================================================================
// PERMISSION HELPERS
// ============================================================================

const BOT_FULL_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.CreatePrivateThreads,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.Connect,
  PermissionFlagsBits.Speak,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
];

const STAFF_TEXT_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.UseExternalEmojis,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.MentionEveryone,
];

const STAFF_VOICE_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.Connect,
  PermissionFlagsBits.Speak,
  PermissionFlagsBits.Stream,
  PermissionFlagsBits.UseVAD,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
];

const MEMBER_ALLOW_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.UseExternalEmojis,
  PermissionFlagsBits.Connect,
  PermissionFlagsBits.Speak,
  PermissionFlagsBits.Stream,
  PermissionFlagsBits.UseVAD,
];

const READ_ONLY_DENY = [
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.CreatePrivateThreads,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.AddReactions,
];

function expandKeys(keys) {
  const result = new Set();
  for (const k of keys) {
    if (k === 'bot') continue;
    if (STRUCTURE.groups[k]) {
      for (const rk of STRUCTURE.groups[k]) result.add(rk);
    } else {
      result.add(k);
    }
  }
  return Array.from(result);
}

function buildCategoryOverwrites(cat, roleMap, botRoleId, everyoneId) {
  const overwrites = [];
  const staffSet = new Set(STRUCTURE.groups.staff);
  const readOnlyExceptSet = cat.readOnlyExcept ? new Set(expandKeys(cat.readOnlyExcept)) : null;

  if (cat.access === 'everyone') {
    overwrites.push({
      id: everyoneId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: readOnlyExceptSet ? READ_ONLY_DENY : [],
    });
    for (const rk of STRUCTURE.groups.staff) {
      if (roleMap[rk]) {
        overwrites.push({ id: roleMap[rk], allow: [...new Set([...STAFF_TEXT_PERMS, ...STAFF_VOICE_PERMS])] });
      }
    }
  } else {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] });
    for (const rk of expandKeys(cat.access)) {
      const roleId = roleMap[rk];
      if (!roleId) continue;
      const isStaff = staffSet.has(rk);
      if (readOnlyExceptSet && !readOnlyExceptSet.has(rk)) {
        overwrites.push({
          id: roleId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            ...(isStaff ? [PermissionFlagsBits.MoveMembers, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.DeafenMembers] : []),
          ],
          deny: READ_ONLY_DENY,
        });
      } else {
        overwrites.push({
          id: roleId,
          allow: isStaff ? [...new Set([...STAFF_TEXT_PERMS, ...STAFF_VOICE_PERMS])] : MEMBER_ALLOW_PERMS,
        });
      }
    }
  }

  if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
  return overwrites;
}

function buildChannelOverwrites(ch, cat, roleMap, botRoleId, everyoneId) {
  const hasCustom = Boolean(ch.readOnlyExcept) || Boolean(ch.accessOverride) || Boolean(ch.customRule);
  if (!hasCustom) return undefined;

  const staffSet = new Set(STRUCTURE.groups.staff);
  const overwrites = [];

  if (ch.customRule === 'interview_room') {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] });
    if (roleMap.applicant) {
      overwrites.push({ id: roleMap.applicant, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect] });
    }
    for (const rk of STRUCTURE.groups.staff) {
      if (roleMap[rk]) overwrites.push({ id: roleMap[rk], allow: STAFF_VOICE_PERMS });
    }
    if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
    return overwrites;
  }

  if (ch.customRule === 'locked_counter') {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] });
    for (const rk of expandKeys(cat.access === 'everyone' ? ['players', 'staff'] : cat.access)) {
      if (roleMap[rk]) overwrites.push({ id: roleMap[rk], allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect] });
    }
    if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
    return overwrites;
  }

  if (ch.customRule === 'town_hall_stage') {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] });
    for (const rk of STRUCTURE.groups.players) {
      if (!roleMap[rk]) continue;
      if (staffSet.has(rk)) {
        overwrites.push({ id: roleMap[rk], allow: [...STAFF_VOICE_PERMS, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.RequestToSpeak] });
      } else {
        overwrites.push({ id: roleMap[rk], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.RequestToSpeak] });
      }
    }
    if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
    return overwrites;
  }

  if (ch.customRule === 'no_stream') {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] });
    for (const rk of expandKeys(cat.access)) {
      if (!roleMap[rk]) continue;
      overwrites.push(
        staffSet.has(rk)
          ? { id: roleMap[rk], allow: STAFF_VOICE_PERMS }
          : { id: roleMap[rk], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.UseVAD], deny: [PermissionFlagsBits.Stream] }
      );
    }
    if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
    return overwrites;
  }

  if (ch.customRule === 'staff_move_only') {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] });
    for (const rk of expandKeys(cat.access)) {
      if (!roleMap[rk]) continue;
      overwrites.push(
        staffSet.has(rk)
          ? { id: roleMap[rk], allow: STAFF_VOICE_PERMS }
          : { id: roleMap[rk], allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Speak, PermissionFlagsBits.UseVAD], deny: [PermissionFlagsBits.Connect] }
      );
    }
    if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
    return overwrites;
  }

  const accessSpec = ch.accessOverride || cat.access;
  const readOnlyExceptSet = ch.readOnlyExcept ? new Set(expandKeys(ch.readOnlyExcept)) : null;

  if (accessSpec === 'everyone') {
    overwrites.push({
      id: everyoneId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: readOnlyExceptSet ? READ_ONLY_DENY : [],
    });
  } else {
    overwrites.push({ id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] });
    for (const rk of expandKeys(accessSpec)) {
      const roleId = roleMap[rk];
      if (!roleId) continue;
      const isStaff = staffSet.has(rk);
      if (readOnlyExceptSet && !readOnlyExceptSet.has(rk)) {
        overwrites.push({
          id: roleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
          deny: READ_ONLY_DENY,
        });
      } else {
        overwrites.push({
          id: roleId,
          allow: isStaff ? [...new Set([...STAFF_TEXT_PERMS, ...STAFF_VOICE_PERMS])] : MEMBER_ALLOW_PERMS,
        });
      }
    }
  }

  if (botRoleId) overwrites.push({ id: botRoleId, allow: BOT_FULL_PERMS });
  return overwrites;
}

// ============================================================================
// MAIN SETUP LOGIC
// ============================================================================

async function runSetup() {
  const token = process.env.DISCORD_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!token || !guildId) {
    console.error('❌ Missing DISCORD_TOKEN or DISCORD_GUILD_ID in bot/.env');
    process.exit(1);
  }

  const configPath = path.resolve(__dirname, '../../config/config.json');
  const existingConfig = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : null;

  console.log(`\n🤠 West Haven — Discord Setup Script`);
  console.log(`   Mode: ${DRY_RUN ? 'DRY RUN' : 'LIVE'}${RENAME_MODE ? ' + RENAME' : ''}\n`);

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, async () => {
    try {
      const guild = await client.guilds.fetch(guildId);
      await guild.roles.fetch();
      await guild.channels.fetch();

      const me = await guild.members.fetchMe();
      const botRole = me.roles.botRole || me.roles.highest;
      const everyoneRole = guild.roles.everyone;
      const isCommunity = guild.features.includes('COMMUNITY');

      const config = {
        guildId: guild.id,
        botRoleId: botRole ? botRole.id : null,
        roles: {},
        categories: {},
        channels: {},
      };

      // 1. @everyone restrictions
      const staffRoleSet = new Set(STRUCTURE.groups.staff);
      if (!DRY_RUN) {
        const cleaned = everyoneRole.permissions.remove([
          PermissionFlagsBits.MentionEveryone,
          PermissionFlagsBits.CreateInstantInvite,
        ]);
        await everyoneRole.setPermissions(cleaned, 'West Haven setup: restrict @everyone/@here and invites');
      }

      // 2. Roles
      console.log('--- ROLES ---');
      for (const r of STRUCTURE.roles) {
        let existing = guild.roles.cache.find((role) => role.name === r.name);
        if (!existing && RENAME_MODE && existingConfig?.roles?.[r.key]) {
          existing = guild.roles.cache.get(existingConfig.roles[r.key]);
        }

        if (existing) {
          if (RENAME_MODE && existing.name !== r.name && !DRY_RUN) {
            await existing.setName(r.name, 'West Haven --rename');
            console.log(`[RENAME] Role -> ${r.name} (${existing.id})`);
          } else {
            console.log(`[SKIP] Role exists: ${r.name} (${existing.id})`);
          }
          config.roles[r.key] = existing.id;
          continue;
        }

        const isStaff = staffRoleSet.has(r.key);
        if (DRY_RUN) {
          console.log(`[DRY] Would create role: ${r.name} (key=${r.key}, color=${r.color})`);
          config.roles[r.key] = `DRY_ROLE_${r.key}`;
        } else {
          const created = await guild.roles.create({
            name: r.name,
            colors: { primaryColor: r.color },
            hoist: r.hoist,
            mentionable: r.mentionable,
            permissions: isStaff ? [PermissionFlagsBits.CreateInstantInvite, PermissionFlagsBits.MentionEveryone] : [],
            reason: 'West Haven Discord setup',
          });
          console.log(`[CREATE] Role: ${r.name} (${created.id})`);
          config.roles[r.key] = created.id;
        }
      }

      // 3. Categories & Channels
      console.log('\n--- CATEGORIES & CHANNELS ---');
      for (const cat of STRUCTURE.categories) {
        let categoryObj = guild.channels.cache.find(
          (c) => c.type === ChannelType.GuildCategory && c.name === cat.name
        );
        if (!categoryObj && RENAME_MODE && existingConfig?.categories?.[cat.key]) {
          categoryObj = guild.channels.cache.get(existingConfig.categories[cat.key]);
        }

        if (categoryObj) {
          if (RENAME_MODE && categoryObj.name !== cat.name && !DRY_RUN) {
            await categoryObj.setName(cat.name, 'West Haven --rename');
            console.log(`[RENAME] Category -> ${cat.name} (${categoryObj.id})`);
          } else {
            console.log(`[SKIP] Category exists: ${cat.name} (${categoryObj.id})`);
          }
          config.categories[cat.key] = categoryObj.id;
        } else if (DRY_RUN) {
          console.log(`[DRY] Would create category: ${cat.name}`);
          config.categories[cat.key] = `DRY_CAT_${cat.key}`;
        } else {
          categoryObj = await guild.channels.create({
            name: cat.name,
            type: ChannelType.GuildCategory,
            permissionOverwrites: buildCategoryOverwrites(cat, config.roles, botRole?.id, everyoneRole.id),
            reason: 'West Haven Discord setup',
          });
          console.log(`[CREATE] Category: ${cat.name} (${categoryObj.id})`);
          config.categories[cat.key] = categoryObj.id;
        }

        for (const ch of cat.channels) {
          let desiredType = ChannelType.GuildText;
          if (ch.type === 'voice') desiredType = ChannelType.GuildVoice;
          if (ch.type === 'stage') {
            if (isCommunity) desiredType = ChannelType.GuildStageVoice;
            else {
              desiredType = ChannelType.GuildVoice;
              console.warn(`⚠️  [WARN] Community not enabled — "${ch.name}" created as Voice.`);
            }
          }

          let existingCh = categoryObj
            ? guild.channels.cache.find((c) => c.parentId === categoryObj.id && c.name === ch.name)
            : null;
          if (!existingCh && RENAME_MODE && existingConfig?.channels?.[ch.key]) {
            existingCh = guild.channels.cache.get(existingConfig.channels[ch.key]);
          }

          if (existingCh) {
            if (RENAME_MODE && existingCh.name !== ch.name && !DRY_RUN) {
              await existingCh.setName(ch.name, 'West Haven --rename');
              console.log(`  [RENAME] Channel -> ${ch.name} (${existingCh.id})`);
            } else {
              console.log(`  [SKIP] Channel exists: ${ch.name} (${existingCh.id})`);
            }
            config.channels[ch.key] = existingCh.id;
            continue;
          }

          if (DRY_RUN) {
            console.log(`  [DRY] Would create ${ch.type}: ${ch.name}`);
            config.channels[ch.key] = `DRY_CH_${ch.key}`;
          } else {
            const opts = {
              name: ch.name,
              type: desiredType,
              parent: categoryObj.id,
              reason: 'West Haven Discord setup',
            };
            const chOverwrites = buildChannelOverwrites(ch, cat, config.roles, botRole?.id, everyoneRole.id);
            if (chOverwrites) opts.permissionOverwrites = chOverwrites;
            if (ch.userLimit && desiredType === ChannelType.GuildVoice) opts.userLimit = ch.userLimit;

            const createdCh = await guild.channels.create(opts);
            console.log(`  [CREATE] ${ch.type.toUpperCase()}: ${ch.name} (${createdCh.id})`);
            config.channels[ch.key] = createdCh.id;
          }
        }
      }

      // 4. AFK channel
      const afkChannelId = config.channels[STRUCTURE.afk.channelKey];
      if (!DRY_RUN && afkChannelId) {
        await guild.edit({ afkChannel: afkChannelId, afkTimeout: STRUCTURE.afk.timeoutSeconds });
      }

      // 5. Write config.json
      if (!DRY_RUN) {
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
        console.log(`\n💾 Saved IDs to ${configPath}`);
      }
    } catch (err) {
      console.error('❌ Setup failed:', err);
      process.exitCode = 1;
    } finally {
      client.destroy();
    }
  });

  await client.login(token);
}

runSetup();
