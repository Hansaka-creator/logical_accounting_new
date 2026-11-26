-- Part 2b: Gemini marking queue and teacher-review state.
-- Run this ONCE against the la_staging database before deploying Part 2b.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS la_daily_mark_jobs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  attempt_id INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  available_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE la_daily_mark_jobs MODIFY status VARCHAR(20) NOT NULL DEFAULT 'pending';
ALTER TABLE la_daily_mark_jobs ADD COLUMN IF NOT EXISTS attempt_count INT NOT NULL DEFAULT 0;
ALTER TABLE la_daily_mark_jobs ADD COLUMN IF NOT EXISTS started_at DATETIME NULL;
ALTER TABLE la_daily_mark_jobs ADD COLUMN IF NOT EXISTS completed_at DATETIME NULL;
ALTER TABLE la_daily_mark_jobs ADD COLUMN IF NOT EXISTS last_error TEXT NULL;

ALTER TABLE quiz_attempt_answers MODIFY grading_status VARCHAR(20) NOT NULL DEFAULT 'final';
ALTER TABLE quiz_attempt_answers MODIFY graded_by VARCHAR(20) NOT NULL DEFAULT 'unanswered';
ALTER TABLE quiz_attempt_answers ADD COLUMN IF NOT EXISTS ai_confidence DECIMAL(5,2) NULL;
ALTER TABLE quiz_attempt_answers ADD COLUMN IF NOT EXISTS ai_decision ENUM('auto','review','failed') NULL;
ALTER TABLE quiz_attempt_answers ADD COLUMN IF NOT EXISTS ai_reviewed_at DATETIME NULL;
ALTER TABLE quiz_attempt_answers ADD COLUMN IF NOT EXISTS ai_reviewed_by INT NULL;

ALTER TABLE attempts MODIFY grading_status VARCHAR(20) NULL;
