PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_ballots` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_key` text NOT NULL,
	`candidate_key` text NOT NULL,
	`score` real NOT NULL,
	`terms` text NOT NULL,
	`won` integer NOT NULL,
	CONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),
	CONSTRAINT `fk_ballots_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)
);
--> statement-breakpoint
INSERT INTO `__new_ballots`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_key`, `candidate_key`, `score`, `terms`, `won`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_key`, `candidate_key`, `score`, `terms`, `won` FROM `ballots`;--> statement-breakpoint
DROP TABLE `ballots`;--> statement-breakpoint
ALTER TABLE `__new_ballots` RENAME TO `ballots`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_edges` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_object` text NOT NULL,
	`right_object` text,
	`left_key` text NOT NULL,
	`right_key` text,
	`state` text NOT NULL,
	`runs` integer NOT NULL,
	`missing` integer NOT NULL,
	`relation` text,
	`confidence` real,
	`margin` real,
	`pinned` integer,
	`reason` text,
	`reason_detail` text,
	`moved_from` text,
	`moved_why` text,
	CONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),
	CONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),
	CONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),
	CONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),
	CONSTRAINT "edges_shape" CHECK(("state" = 'orphan' and "right_key" is null and "right_object" is null and "relation" is null and "confidence" is null and "margin" is null and "pinned" is null and "reason" is null) or ("state" <> 'orphan' and "right_key" is not null and "right_object" is not null and "relation" is not null and "confidence" is not null and "margin" is not null and "pinned" is not null and "reason" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_edges`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why` FROM `edges`;--> statement-breakpoint
DROP TABLE `edges`;--> statement-breakpoint
ALTER TABLE `__new_edges` RENAME TO `edges`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_observations` (
	`object_id` text NOT NULL,
	`revision` integer NOT NULL,
	`observation` text NOT NULL,
	`width` integer NOT NULL,
	`width_from` integer NOT NULL,
	`width_to` integer NOT NULL,
	`width_from_edge` text DEFAULT 'range' NOT NULL,
	`width_to_edge` text DEFAULT 'range' NOT NULL,
	`parent_key` text,
	`name` text,
	`box_x` real,
	`box_y` real,
	`box_w` real,
	`box_h` real,
	`text` text,
	`fingerprint` text,
	`unit_key` text,
	`facts` text,
	`at` integer NOT NULL,
	CONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`, `observation`),
	CONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`),
	CONSTRAINT `fk_observations_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)
);
--> statement-breakpoint
INSERT INTO `__new_observations`(`object_id`, `revision`, `observation`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `unit_key`, `facts`, `at`) SELECT `object_id`, `revision`, `observation`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `unit_key`, `facts`, `at` FROM `observations`;--> statement-breakpoint
DROP TABLE `observations`;--> statement-breakpoint
ALTER TABLE `__new_observations` RENAME TO `observations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_designs` (
	`file` text NOT NULL,
	`node` text NOT NULL,
	`version` text,
	`document` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`)
);
--> statement-breakpoint
INSERT INTO `__new_designs`(`file`, `node`, `version`, `document`, `at`) SELECT `file`, `node`, `version`, `document`, `at` FROM `designs`;--> statement-breakpoint
DROP TABLE `designs`;--> statement-breakpoint
ALTER TABLE `__new_designs` RENAME TO `designs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce("right_key", ''));