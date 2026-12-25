CREATE TABLE `checkouts` (
	`checkout_id` text PRIMARY KEY,
	`path` text NOT NULL,
	`repo` text,
	`parent` text,
	`created` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`state` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checkouts_path` ON `checkouts` (`path`);--> statement-breakpoint
CREATE INDEX `checkouts_state` ON `checkouts` (`state`,`last_seen`);--> statement-breakpoint
INSERT INTO `checkouts` (`checkout_id`, `path`, `repo`, `parent`, `created`, `last_seen`, `state`)
SELECT lower(hex(randomblob(16))), `targets`.`project`, NULL, NULL,
	coalesce(min(`runs`.`at`), cast(strftime('%s', 'now') as integer) * 1000),
	coalesce(max(`runs`.`at`), cast(strftime('%s', 'now') as integer) * 1000),
	'live'
FROM `targets` LEFT JOIN `runs` ON `runs`.`target_id` = `targets`.`target_id`
GROUP BY `targets`.`project`;--> statement-breakpoint
ALTER TABLE `runs` ADD `checkout` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `branch` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `head` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `dirty` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `tree_unread` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `ballots_reclaimed` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `observations_reclaimed` integer;--> statement-breakpoint
UPDATE `runs` SET `checkout` = (
	SELECT `checkouts`.`checkout_id` FROM `targets`
	JOIN `checkouts` ON `checkouts`.`path` = `targets`.`project`
	WHERE `targets`.`target_id` = `runs`.`target_id`
);--> statement-breakpoint
CREATE INDEX `runs_checkout` ON `runs` (`checkout`,`at`);--> statement-breakpoint
CREATE TABLE `__new_designs` (
	`file` text NOT NULL,
	`node` text NOT NULL,
	`version` text,
	`render` text,
	`document` text,
	`reclaimed` integer,
	`at` integer NOT NULL,
	CONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`),
	CONSTRAINT "designs_reclaimed" CHECK(("document" is null) = ("reclaimed" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_designs`(`file`, `node`, `version`, `render`, `document`, `reclaimed`, `at`) SELECT `file`, `node`, `version`, `render`, `document`, NULL, `at` FROM `designs`;--> statement-breakpoint
DROP TABLE `designs`;--> statement-breakpoint
ALTER TABLE `__new_designs` RENAME TO `designs`;--> statement-breakpoint
CREATE UNIQUE INDEX `designs_version` ON `designs` (`file`,`node`,coalesce("version", ''));--> statement-breakpoint
CREATE INDEX `designs_render` ON `designs` (`file`,`render`);--> statement-breakpoint
CREATE INDEX `designs_at` ON `designs` (`at`);
