ALTER TABLE `plans` ADD `weeks` integer;--> statement-breakpoint
ALTER TABLE `plans` ADD `active_since` text;--> statement-breakpoint
ALTER TABLE `plans` ADD `active_until` text;--> statement-breakpoint
ALTER TABLE `training_programs` ADD `active_since` text;--> statement-breakpoint
ALTER TABLE `training_programs` ADD `active_until` text;--> statement-breakpoint
-- The active plan and program started at least when they were created: the best guess for rows made before this column.
UPDATE `plans` SET `active_since` = date(`created_at`, 'unixepoch', 'localtime') WHERE `is_active` = 1;--> statement-breakpoint
UPDATE `training_programs` SET `active_since` = date(`created_at`, 'unixepoch', 'localtime') WHERE `is_active` = 1;
