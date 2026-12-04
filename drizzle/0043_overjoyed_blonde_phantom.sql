CREATE TABLE `coach_chats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_chats_user` ON `coach_chats` (`user_id`);--> statement-breakpoint
ALTER TABLE `coach_messages` ADD `chat_id` integer REFERENCES coach_chats(id) ON UPDATE no action ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `coach_messages_chat` ON `coach_messages` (`chat_id`);--> statement-breakpoint
-- The single chat each user had becomes their first conversation.
INSERT INTO `coach_chats` (`user_id`, `created_at`) SELECT `user_id`, min(`created_at`) FROM `coach_messages` WHERE `session_id` IS NULL GROUP BY `user_id`;--> statement-breakpoint
UPDATE `coach_messages` SET `chat_id` = (SELECT c.`id` FROM `coach_chats` c WHERE c.`user_id` = `coach_messages`.`user_id`) WHERE `session_id` IS NULL;