ALTER TABLE `workout_sessions` ADD `started_at` integer;--> statement-breakpoint
-- Sessions created before this column started when they were created.
UPDATE `workout_sessions` SET `started_at` = `created_at`;