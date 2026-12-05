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
CREATE INDEX `feedback_status` ON `feedback` (`status`);--> statement-breakpoint
CREATE TABLE `video_analyses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`session_id` integer,
	`exercise_id` integer,
	`move` text NOT NULL,
	`status` text DEFAULT 'in_coda' NOT NULL,
	`file` text,
	`mime` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`result` text,
	`error` text,
	`worker` text,
	`claimed_at` integer,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `workout_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `video_analyses_user` ON `video_analyses` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `video_analyses_status` ON `video_analyses` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `video_feedback` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`analysis_id` integer NOT NULL,
	`rep` integer NOT NULL,
	`note` text,
	`verdict` text NOT NULL,
	`comment` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`analysis_id`) REFERENCES `video_analyses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `video_feedback_analysis` ON `video_feedback` (`analysis_id`);