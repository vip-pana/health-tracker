ALTER TABLE `workout_sessions` ADD `client_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `workout_sessions_user_client` ON `workout_sessions` (`user_id`,`client_id`);--> statement-breakpoint
ALTER TABLE `workout_sets` ADD `client_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `workout_sets_user_client` ON `workout_sets` (`user_id`,`client_id`);