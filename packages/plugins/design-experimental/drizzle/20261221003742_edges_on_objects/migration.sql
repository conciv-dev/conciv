CREATE TABLE `ballots` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` text NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_key` text NOT NULL,
	`candidate_key` text NOT NULL,
	`score` real NOT NULL,
	`terms` text NOT NULL,
	`won` integer NOT NULL,
	CONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)
);
--> statement-breakpoint
CREATE TABLE `edges` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` text NOT NULL,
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
	CONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),
	CONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),
	CONSTRAINT "edges_shape" CHECK(("state" = 'orphan' and "right_key" is null and "right_object" is null and "relation" is null and "confidence" is null and "margin" is null and "pinned" is null and "reason" is null) or ("state" <> 'orphan' and "right_key" is not null and "right_object" is not null and "relation" is not null and "confidence" is not null and "margin" is not null and "pinned" is not null and "reason" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce("right_key", ''));