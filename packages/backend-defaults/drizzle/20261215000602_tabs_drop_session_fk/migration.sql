CREATE TABLE `__new_tabs` (
	`id` text PRIMARY KEY,
	`session_id` text,
	`connection_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`focused_at` integer,
	`visible` integer NOT NULL,
	`open` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_tabs`(`id`, `session_id`, `connection_id`, `url`, `title`, `focused_at`, `visible`, `open`, `updated_at`) SELECT `id`, `session_id`, `connection_id`, `url`, `title`, `focused_at`, `visible`, `open`, `updated_at` FROM `tabs`;--> statement-breakpoint
DROP TABLE `tabs`;--> statement-breakpoint
ALTER TABLE `__new_tabs` RENAME TO `tabs`;--> statement-breakpoint
CREATE INDEX `tabs_session_open_idx` ON `tabs` (`session_id`,`open`);