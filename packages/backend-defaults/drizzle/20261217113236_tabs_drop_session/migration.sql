DROP INDEX IF EXISTS `tabs_session_open_idx`;--> statement-breakpoint
ALTER TABLE `tabs` DROP COLUMN `session_id`;