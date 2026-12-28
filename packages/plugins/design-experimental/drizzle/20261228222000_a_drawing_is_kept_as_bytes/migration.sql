ALTER TABLE `images` ADD `format` text DEFAULT 'png' NOT NULL;--> statement-breakpoint
DROP INDEX IF EXISTS `assets_exported`;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_exported` ON `assets` (`file`,`node`,`render`,`scale`,`role`);