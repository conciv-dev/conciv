CREATE TABLE `session_harnesses` (
	`session_id` text NOT NULL,
	`harness_kind` text NOT NULL,
	`harness_session_id` text NOT NULL,
	`cwd` text NOT NULL,
	`created_at` integer NOT NULL,
	`ended_at` integer,
	CONSTRAINT `fk_session_harnesses_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
DROP INDEX IF EXISTS `sessions_native_key_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `session_harnesses_native_key_unique` ON `session_harnesses` (`harness_kind`,`cwd`,`harness_session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `session_harnesses_open_unique` ON `session_harnesses` (`session_id`) WHERE ("session_harnesses"."ended_at" is null);--> statement-breakpoint
CREATE INDEX `session_harnesses_session_idx` ON `session_harnesses` (`session_id`);--> statement-breakpoint
--- Carry over the harness session every row is on right now. Its start is the session's own `created_at`:
--- the instant the harness minted the thread was never recorded.
INSERT OR IGNORE INTO `session_harnesses` (`session_id`, `harness_kind`, `harness_session_id`, `cwd`, `created_at`, `ended_at`)
SELECT `id`, `harness_kind`, `harness_session_id`, `cwd`, `created_at`, NULL FROM `sessions` WHERE `harness_session_id` IS NOT NULL;--> statement-breakpoint
--- Carry over every harness session a switch left behind (`chat_metadata`, namespace `conciv.session.earlierNatives`).
--- Three values here are approximations, not records, because the old shape never stored them:
--- `ended_at` is the session's `updated_at`, the latest instant the switch can have happened, not the switch itself;
--- `created_at` is the session's own `created_at`, the instant the CHAT was created rather than the instant that
--- thread started: the earliest the thread can have begun, not when it did;
--- `cwd` is the session's current folder, which is wrong for a chat that moved after the switch.
--- `OR IGNORE` drops an entry whose (harness_kind, cwd, harness_session_id) another row already holds -- the row
--- carried above wins, since a thread belongs to the session that holds it now.
INSERT OR IGNORE INTO `session_harnesses` (`session_id`, `harness_kind`, `harness_session_id`, `cwd`, `created_at`, `ended_at`)
SELECT `s`.`id`, json_extract(`earlier`.`value`, '$.harnessKind'), json_extract(`earlier`.`value`, '$.nativeId'), `s`.`cwd`, `s`.`created_at`, `s`.`updated_at`
FROM `chat_metadata` JOIN `sessions` AS `s` ON `s`.`id` = `chat_metadata`.`key`, json_each(`chat_metadata`.`value_json`) AS `earlier`
WHERE `chat_metadata`.`namespace` = 'conciv.session.earlierNatives'
AND json_extract(`earlier`.`value`, '$.harnessKind') IS NOT NULL
AND json_extract(`earlier`.`value`, '$.nativeId') IS NOT NULL;--> statement-breakpoint
DELETE FROM `chat_metadata` WHERE `namespace` = 'conciv.session.earlierNatives';--> statement-breakpoint
ALTER TABLE `sessions` DROP COLUMN `harness_session_id`;