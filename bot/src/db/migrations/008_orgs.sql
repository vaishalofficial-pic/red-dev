-- ============================================================================
-- West Haven Bot — Dynamic Businesses, Gangs & Business Logs (Migration 008)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_orgs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  org_type ENUM('business', 'gang') NOT NULL,
  name VARCHAR(100) NOT NULL,
  rsg_key VARCHAR(64) NULL,
  owner_discord_id VARCHAR(32) NOT NULL,
  role_id VARCHAR(32) NOT NULL,
  text_channel_id VARCHAR(32) NOT NULL,
  voice_channel_id VARCHAR(32) NULL,
  log_channel_id VARCHAR(32) NULL,
  registry_message_id VARCHAR(32) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_orgs_role (role_id),
  INDEX idx_wh_orgs_rsg (rsg_key, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_org_members (
  org_id BIGINT UNSIGNED NOT NULL,
  discord_id VARCHAR(32) NOT NULL,
  rank_role ENUM('member', 'manager', 'coboss', 'owner') NOT NULL DEFAULT 'member',
  hired_by VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (org_id, discord_id),
  CONSTRAINT fk_org_mem_org FOREIGN KEY (org_id) REFERENCES wh_orgs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_org_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  org_id BIGINT UNSIGNED NOT NULL,
  actor_id VARCHAR(32) NULL,
  target_id VARCHAR(32) NULL,
  action VARCHAR(64) NOT NULL,
  summary VARCHAR(512) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_org_logs_org (org_id, created_at),
  CONSTRAINT fk_org_log_org FOREIGN KEY (org_id) REFERENCES wh_orgs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_warrants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  target_name VARCHAR(100) NOT NULL,
  charge TEXT NOT NULL,
  issued_by VARCHAR(32) NOT NULL,
  status ENUM('active', 'served', 'cleared') NOT NULL DEFAULT 'active',
  message_id VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
