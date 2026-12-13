-- ============================================================================
-- West Haven Bot — Extras: Co-Sign Queue & Compensation Queue (Migration 007)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_cosign_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trainee_id VARCHAR(32) NOT NULL,
  action_type ENUM('app_approve', 'app_deny', 'mod_warn', 'mod_kick') NOT NULL,
  payload JSON NOT NULL,
  status ENUM('pending', 'approved', 'cancelled') NOT NULL DEFAULT 'pending',
  cosigned_by VARCHAR(32) NULL,
  message_id VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  INDEX idx_wh_cosign_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_compensations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NOT NULL,
  grant_type ENUM('cash', 'bank', 'item') NOT NULL,
  item_or_account VARCHAR(64) NOT NULL,
  amount INT UNSIGNED NOT NULL,
  reason VARCHAR(255) NOT NULL,
  issued_by VARCHAR(32) NOT NULL,
  claimed TINYINT(1) NOT NULL DEFAULT 0,
  claimed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_comp_discord (discord_id, claimed)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
