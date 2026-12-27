CREATE TABLE `__new_objects` (
	`object_id` text PRIMARY KEY,
	`model` text NOT NULL,
	`key` text NOT NULL,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_objects` (`object_id`, `model`, `key`, `first_seen`, `last_seen`) SELECT `object_id`, `model`, `key`, min(`first_seen`), max(`last_seen`) FROM `objects` GROUP BY `object_id`;
--> statement-breakpoint
CREATE TABLE `__new_observations` (
	`object_id` text NOT NULL,
	`revision` integer NOT NULL,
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
	`appearance` text,
	`unit_key` text,
	`at` integer NOT NULL,
	CONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`),
	CONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `__new_objects`(`object_id`),
	CONSTRAINT `fk_observations_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)
);
--> statement-breakpoint
INSERT INTO `__new_observations` SELECT `object_id`, `revision`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `appearance`, `unit_key`, `at` FROM `observations`;
--> statement-breakpoint
DROP TABLE `observations`;
--> statement-breakpoint
ALTER TABLE `__new_observations` RENAME TO `observations`;
--> statement-breakpoint
CREATE INDEX `observations_width` ON `observations` (`object_id`,`width_from`,`width_to`,`revision`);
--> statement-breakpoint
CREATE INDEX `observations_revision` ON `observations` (`revision`);
--> statement-breakpoint
CREATE TABLE `__new_edges` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_object` text NOT NULL,
	`right_object` text,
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
	`cover_id` text,
	`cover_level` integer,
	`refused_tests` text,
	`refused_confidence` real,
	`refused_margin` real,
	CONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),
	CONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),
	CONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `__new_objects`(`object_id`),
	CONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `__new_objects`(`object_id`),
	CONSTRAINT "edges_cover" CHECK(("cover_id" is null) = ("cover_level" is null)),
	CONSTRAINT "edges_shape" CHECK(("state" = 'orphan' and "right_object" is null and "relation" is null and "confidence" is null and "margin" is null and "pinned" is null and "reason" is null) or ("state" <> 'orphan' and "right_object" is not null and "relation" is not null and "confidence" is not null and "margin" is not null and "pinned" is not null and "reason" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_edges` SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level`, `refused_tests`, `refused_confidence`, `refused_margin` FROM `edges`;
--> statement-breakpoint
DROP TABLE `edges`;
--> statement-breakpoint
ALTER TABLE `__new_edges` RENAME TO `edges`;
--> statement-breakpoint
CREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_object`,coalesce("right_object", ''));
--> statement-breakpoint
DROP TABLE `objects`;
--> statement-breakpoint
ALTER TABLE `__new_objects` RENAME TO `objects`;
--> statement-breakpoint
CREATE INDEX `objects_model` ON `objects` (`model`,`key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `designs_version` ON `designs` (`file`,`node`,coalesce("version", ''));
--> statement-breakpoint
CREATE INDEX `designs_render` ON `designs` (`file`,`render`);
