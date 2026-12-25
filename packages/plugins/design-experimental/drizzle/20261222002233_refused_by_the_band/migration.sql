ALTER TABLE `ballots` RENAME COLUMN `won` TO `chosen`;--> statement-breakpoint
ALTER TABLE `edges` ADD `refused_tests` text;--> statement-breakpoint
ALTER TABLE `edges` ADD `refused_confidence` real;--> statement-breakpoint
ALTER TABLE `edges` ADD `refused_margin` real;