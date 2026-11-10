ALTER TABLE `exercises` ADD `bench_angle` integer;--> statement-breakpoint
-- Incline bench exercises already in every catalog start at 30 degrees.
UPDATE `exercises` SET `bench_angle` = 30 WHERE `name` = 'Panca inclinata con manubri';