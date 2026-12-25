CREATE TABLE `shots` (
	`file` text NOT NULL,
	`node` text NOT NULL,
	`render` text NOT NULL,
	`scale` real NOT NULL,
	`digest` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `shots_pk` PRIMARY KEY(`file`, `node`, `render`, `scale`),
	CONSTRAINT `fk_shots_digest_images_digest_fk` FOREIGN KEY (`digest`) REFERENCES `images`(`digest`)
);
--> statement-breakpoint
ALTER TABLE `designs` ADD `render` text;