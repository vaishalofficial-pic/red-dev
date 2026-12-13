-- ============================================================================
-- West Haven Bot — Duty Sessions & Player Links (Migration 005)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_duty_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NOT NULL,
  staff_name VARCHAR(64) NULL,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP NULL,
  duration_seconds INT UNSIGNED NULL,
  PRIMARY KEY (id),
  INDEX idx_wh_duty_discord (discord_id, ended_at),
  INDEX idx_wh_duty_started (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_player_links (
  discord_id VARCHAR(32) NOT NULL,
  citizenid VARCHAR(64) NULL,
  license VARCHAR(128) NULL,
  last_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  playtime_minutes INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (discord_id),
  INDEX idx_wh_links_citizen (citizenid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
