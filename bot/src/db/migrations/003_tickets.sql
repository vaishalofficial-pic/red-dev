-- ============================================================================
-- West Haven Bot — Ticket System ("Telegrams") (Migration 003)
-- ============================================================================

CREATE TABLE IF NOT EXISTS wh_ticket_counter (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  last_number BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO wh_ticket_counter (id, last_number) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS wh_tickets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_number VARCHAR(16) NOT NULL UNIQUE,
  type VARCHAR(48) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Open',
  reporter_discord_id VARCHAR(32) NOT NULL,
  reporter_citizenid VARCHAR(64) NULL,
  subject VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  channel_id VARCHAR(32) NULL,
  panel_message_id VARCHAR(32) NULL,
  claimed_by VARCHAR(32) NULL,
  claimed_at TIMESTAMP NULL,
  escalated TINYINT(1) NOT NULL DEFAULT 0,
  outcome VARCHAR(32) NULL,
  message_to_reporter TEXT NULL,
  message_to_accused TEXT NULL,
  transcript_html MEDIUMTEXT NULL,
  closed_by VARCHAR(32) NULL,
  closed_at TIMESTAMP NULL,
  delete_after TIMESTAMP NULL,
  channel_deleted TINYINT(1) NOT NULL DEFAULT 0,
  unclaimed_ping_sent TINYINT(1) NOT NULL DEFAULT 0,
  unclaimed_admin_ping_sent TINYINT(1) NOT NULL DEFAULT 0,
  waiting_reminder_sent TINYINT(1) NOT NULL DEFAULT 0,
  last_activity_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_tickets_channel (channel_id),
  INDEX idx_wh_tickets_reporter (reporter_discord_id, status),
  INDEX idx_wh_tickets_status_activity (status, last_activity_at),
  INDEX idx_wh_tickets_delete (channel_deleted, delete_after)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_participants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  discord_id VARCHAR(32) NOT NULL,
  role_type ENUM('reporter', 'witness', 'staff') NOT NULL,
  added_by VARCHAR(32) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ticket_participant (ticket_id, discord_id),
  CONSTRAINT fk_ticket_part_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_accused (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  discord_id VARCHAR(32) NULL,
  citizenid VARCHAR(64) NULL,
  identifier_raw VARCHAR(128) NOT NULL,
  added_by VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_accused_ticket (ticket_id),
  INDEX idx_wh_accused_discord (discord_id),
  INDEX idx_wh_accused_citizen (citizenid),
  CONSTRAINT fk_ticket_accused_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  changed_by VARCHAR(32) NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  note VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_status_ticket (ticket_id),
  CONSTRAINT fk_ticket_status_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_notes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  staff_id VARCHAR(32) NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_notes_ticket (ticket_id),
  CONSTRAINT fk_ticket_notes_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  author_id VARCHAR(32) NOT NULL,
  author_tag VARCHAR(64) NOT NULL,
  content TEXT NULL,
  attachments JSON NULL,
  is_staff TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_wh_msgs_ticket (ticket_id),
  CONSTRAINT fk_ticket_msgs_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_ticket_ratings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL UNIQUE,
  reporter_id VARCHAR(32) NOT NULL,
  staff_id VARCHAR(32) NULL,
  rating TINYINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_ticket_ratings_ticket FOREIGN KEY (ticket_id) REFERENCES wh_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wh_pending_notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  discord_id VARCHAR(32) NULL,
  citizenid VARCHAR(64) NULL,
  title VARCHAR(128) NOT NULL,
  message TEXT NOT NULL,
  delivered TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  delivered_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  INDEX idx_wh_pending_discord (discord_id, delivered),
  INDEX idx_wh_pending_citizen (citizenid, delivered)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
