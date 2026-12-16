CREATE TABLE `tab_sessions` (
	`tab_id` text NOT NULL,
	`session_id` text NOT NULL,
	CONSTRAINT `tab_sessions_pk` PRIMARY KEY(`tab_id`, `session_id`)
);
--> statement-breakpoint
DROP INDEX IF EXISTS `tabs_session_open_idx`;--> statement-breakpoint
CREATE INDEX `tab_sessions_session_idx` ON `tab_sessions` (`session_id`);--> statement-breakpoint
ALTER TABLE `tabs` DROP COLUMN `session_id`;