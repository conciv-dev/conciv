CREATE TABLE `assets` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`digest` text NOT NULL,
	`role` text NOT NULL,
	`run` integer,
	`region` text,
	`file` text,
	`node` text,
	`render` text,
	`scale` real,
	`reclaimed` integer,
	`at` integer NOT NULL,
	CONSTRAINT `fk_assets_digest_images_digest_fk` FOREIGN KEY (`digest`) REFERENCES `images`(`digest`),
	CONSTRAINT `fk_assets_run_runs_run_id_fk` FOREIGN KEY (`run`) REFERENCES `runs`(`run_id`),
	CONSTRAINT "assets_of_a_run" CHECK(("run" is null) = ("region" is null)),
	CONSTRAINT "assets_of_an_export" CHECK(("file" is null) = ("node" is null) and ("file" is null) = ("render" is null) and ("file" is null) = ("scale" is null)),
	CONSTRAINT "assets_named" CHECK("run" is not null or "file" is not null)
);
--> statement-breakpoint
ALTER TABLE `images` ADD `reclaimed` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_of_run` ON `assets` (`run`,`region`,`role`);--> statement-breakpoint
CREATE UNIQUE INDEX `assets_exported` ON `assets` (`file`,`node`,`render`,`scale`);--> statement-breakpoint
CREATE INDEX `assets_digest` ON `assets` (`digest`);--> statement-breakpoint
DROP TABLE `shots`;