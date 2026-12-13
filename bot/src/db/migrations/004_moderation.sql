-- ============================================================================
-- West Haven Bot — Moderation Sync (Migration 004)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_moderation (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  action ENUM('warn', 'kick', 'ban', 'unban') NOT NULL,
  target_discord_id VARCHAR(32) NULL,
  target_citizenid VARCHAR(64) NULL,
  staff_discord_id VARCHAR(32) NULL,
  staff_name VARCHAR(64) NULL,
  reason TEXT NOT NULL,
  ticket_number VARCHAR(16) NULL,
  duration_minutes INT UNSIGNED NULL,
  expires_at TIMESTAMP NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  pushed_ingame TINYINT(1) NOT NULL DEFAULT 0,
  unbanned_by VARCHAR(32) NULL,
  unbanned_at TIMESTAMP NULL,
  unban_reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_mod_discord (target_discord_id, action, active),
  INDEX idx_wh_mod_citizen (target_citizenid, action, active),
  INDEX idx_wh_mod_push (pushed_ingame, action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
