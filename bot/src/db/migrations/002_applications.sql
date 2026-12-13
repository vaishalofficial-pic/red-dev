-- ============================================================================
-- West Haven Bot — Whitelist Applications (Migration 002)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NOT NULL,
  discord_tag VARCHAR(64) NULL,
  status ENUM('pending', 'interview', 'approved', 'denied', 'inactive') NOT NULL DEFAULT 'pending',
  answers JSON NOT NULL,
  character_name VARCHAR(100) NULL,
  staff_message_id VARCHAR(32) NULL,
  interview_thread_id VARCHAR(32) NULL,
  decided_by VARCHAR(32) NULL,
  decided_at TIMESTAMP NULL,
  denial_reason TEXT NULL,
  reapply_after TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_apps_discord_status (discord_id, status),
  INDEX idx_wh_apps_reapply (discord_id, reapply_after)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
