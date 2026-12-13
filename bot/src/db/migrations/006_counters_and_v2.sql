-- ============================================================================
-- West Haven Bot — V2 Schema Extensions & Stages 8-11 Tables (Migration 006)
-- ============================================================================

-- Atomic sequential counters (APP-0001, WH-0001, MOD-0001, CHAR-0001, etc.)
CREATE TABLE IF NOT EXISTS wh_counters (
  counter_key VARCHAR(32) NOT NULL PRIMARY KEY,
  last_number BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO wh_counters (counter_key, last_number) VALUES
  ('APP', 0),
  ('WH', 0),
  ('MOD', 0),
  ('CHAR', 0);

-- Sync WH counter with existing wh_ticket_counter if higher
UPDATE wh_counters c
JOIN wh_ticket_counter tc ON tc.id = 1
SET c.last_number = GREATEST(c.last_number, tc.last_number)
WHERE c.counter_key = 'WH';

-- Extend wh_applications for Stage 3 v2 (private channel, tracker, APP-0001, slots, auto-close)
ALTER TABLE wh_applications
  ADD COLUMN IF NOT EXISTS app_number VARCHAR(16) NULL UNIQUE AFTER id,
  ADD COLUMN IF NOT EXISTS channel_id VARCHAR(32) NULL AFTER staff_message_id,
  ADD COLUMN IF NOT EXISTS tracker_message_id VARCHAR(32) NULL AFTER channel_id,
  ADD COLUMN IF NOT EXISTS reviewer_id VARCHAR(32) NULL AFTER tracker_message_id,
  ADD COLUMN IF NOT EXISTS public_reason TEXT NULL AFTER denial_reason,
  ADD COLUMN IF NOT EXISTS close_applicant_at TIMESTAMP NULL AFTER reapply_after,
  ADD COLUMN IF NOT EXISTS delete_channel_at TIMESTAMP NULL AFTER close_applicant_at,
  ADD COLUMN IF NOT EXISTS channel_deleted TINYINT(1) NOT NULL DEFAULT 0 AFTER delete_channel_at,
  ADD COLUMN IF NOT EXISTS reminded_24h TINYINT(1) NOT NULL DEFAULT 0 AFTER channel_deleted;

ALTER TABLE wh_applications
  MODIFY COLUMN status ENUM(
    'pending', 'under_review', 'interview', 'more_info', 'on_hold', 'approved', 'denied', 'withdrawn', 'expired', 'inactive'
  ) NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS wh_application_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  changed_by VARCHAR(32) NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_apphist_app (application_id),
  CONSTRAINT fk_apphist_app FOREIGN KEY (application_id) REFERENCES wh_applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_application_slots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  staff_id VARCHAR(32) NOT NULL,
  slot_time TIMESTAMP NOT NULL,
  selected TINYINT(1) NOT NULL DEFAULT 0,
  reminded_15m TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_slots_app (application_id),
  CONSTRAINT fk_appslot_app FOREIGN KEY (application_id) REFERENCES wh_applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Extend wh_moderation for Stage 5 (MOD-0001, public/internal reason, wall of shame, private flag)
ALTER TABLE wh_moderation
  ADD COLUMN IF NOT EXISTS case_number VARCHAR(16) NULL UNIQUE AFTER id,
  ADD COLUMN IF NOT EXISTS public_reason TEXT NULL AFTER reason,
  ADD COLUMN IF NOT EXISTS is_private TINYINT(1) NOT NULL DEFAULT 0 AFTER active,
  ADD COLUMN IF NOT EXISTS discord_ban TINYINT(1) NOT NULL DEFAULT 0 AFTER is_private,
  ADD COLUMN IF NOT EXISTS wall_message_id VARCHAR(32) NULL AFTER discord_ban,
  ADD COLUMN IF NOT EXISTS source VARCHAR(32) NOT NULL DEFAULT 'discord' AFTER wall_message_id;

-- Stage 9: Roleplay Tools
CREATE TABLE IF NOT EXISTS wh_characters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  char_number VARCHAR(16) NOT NULL UNIQUE,
  discord_id VARCHAR(32) NOT NULL,
  citizenid VARCHAR(64) NULL,
  name VARCHAR(100) NOT NULL,
  age VARCHAR(16) NULL,
  origin VARCHAR(100) NULL,
  bio TEXT NOT NULL,
  photo_url VARCHAR(512) NULL,
  status ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
  registry_message_id VARCHAR(32) NULL,
  decided_by VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_chars_discord (discord_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_articles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_discord_id VARCHAR(32) NOT NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  status ENUM('pending', 'published', 'rejected') NOT NULL DEFAULT 'pending',
  published_message_id VARCHAR(32) NULL,
  approved_by VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_bounties (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  target_name VARCHAR(100) NOT NULL,
  crime TEXT NOT NULL,
  reward VARCHAR(64) NOT NULL,
  image_url VARCHAR(512) NULL,
  issued_by VARCHAR(32) NOT NULL,
  status ENUM('open', 'claimed') NOT NULL DEFAULT 'open',
  claimed_by VARCHAR(100) NULL,
  message_id VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_classifieds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_discord_id VARCHAR(32) NOT NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  message_id VARCHAR(32) NULL,
  expires_at TIMESTAMP NOT NULL,
  expired TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stage 10: Staff Tools
CREATE TABLE IF NOT EXISTS wh_staff_notes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  target_discord_id VARCHAR(32) NOT NULL,
  staff_discord_id VARCHAR(32) NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_staff_notes_target (target_discord_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_staff_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NOT NULL,
  answers JSON NOT NULL,
  status ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
  votes_yes INT UNSIGNED NOT NULL DEFAULT 0,
  votes_no INT UNSIGNED NOT NULL DEFAULT 0,
  message_id VARCHAR(32) NULL,
  decided_by VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_staff_loa (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NOT NULL,
  reason TEXT NOT NULL,
  return_date TIMESTAMP NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  message_id VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_loa_active (active, return_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stage 11: Engagement
CREATE TABLE IF NOT EXISTS wh_streamers (
  discord_id VARCHAR(32) NOT NULL PRIMARY KEY,
  platform ENUM('twitch', 'youtube', 'kick') NOT NULL,
  channel_name VARCHAR(100) NOT NULL,
  is_live TINYINT(1) NOT NULL DEFAULT 0,
  last_notified_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_suggestions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_discord_id VARCHAR(32) NOT NULL,
  content TEXT NOT NULL,
  message_id VARCHAR(32) NULL,
  thread_id VARCHAR(32) NULL,
  status ENUM('open', 'accepted', 'planned', 'denied') NOT NULL DEFAULT 'open',
  upvotes JSON NULL,
  downvotes JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_raffles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  prize VARCHAR(200) NOT NULL,
  winners_count INT UNSIGNED NOT NULL DEFAULT 1,
  ends_at TIMESTAMP NOT NULL,
  ended TINYINT(1) NOT NULL DEFAULT 0,
  message_id VARCHAR(32) NULL,
  host_id VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_raffle_entries (
  raffle_id BIGINT UNSIGNED NOT NULL,
  discord_id VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (raffle_id, discord_id),
  CONSTRAINT fk_raffle_entry FOREIGN KEY (raffle_id) REFERENCES wh_raffles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
