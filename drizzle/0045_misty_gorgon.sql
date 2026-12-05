CREATE TABLE `feedback` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`type` text NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`page` text,
	`device` text,
	`version` text,
	`status` text DEFAULT 'nuova' NOT NULL,
	`digested_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `feedback_user` ON `feedback` (`user_id`);--> statement-breakpoint
CREATE INDEX `feedback_status` ON `feedback` (`status`);