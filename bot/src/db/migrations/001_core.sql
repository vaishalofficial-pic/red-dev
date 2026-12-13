-- ============================================================================
-- West Haven Bot — Core Tables (Migration 001)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category VARCHAR(32) NOT NULL,
  channel_key VARCHAR(64) NULL,
  actor_id VARCHAR(64) NULL,
  target_id VARCHAR(64) NULL,
  action VARCHAR(64) NOT NULL,
  summary VARCHAR(512) NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_logs_category_created (category, created_at),
  INDEX idx_wh_logs_actor (actor_id),
  INDEX idx_wh_logs_target (target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
