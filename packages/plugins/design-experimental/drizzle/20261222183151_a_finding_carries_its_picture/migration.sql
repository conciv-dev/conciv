ALTER TABLE `assets` ADD `pictured_node` text;--> statement-breakpoint
DROP INDEX IF EXISTS `assets_of_run`;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_of_region` ON `assets` (`run`,`region`,`role`) WHERE "assets"."pictured_node" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_of_node` ON `assets` (`run`,`region`,`role`,`pictured_node`) WHERE "assets"."pictured_node" is not null;