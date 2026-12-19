CREATE TABLE `ballots` (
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
	CONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)
);
--> statement-breakpoint
CREATE TABLE `edges` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_key` text NOT NULL,
	`right_key` text,
	`state` text,
	`runs` integer NOT NULL,
	`missing` integer NOT NULL,
	`listed` integer NOT NULL,
	`cardinality` text,
	`confidence` real,
	`margin` real,
	`pinned` integer,
	`reason` text,
	`reason_detail` text,
	`moved_from` text,
	`moved_why` text,
	CONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)
);
--> statement-breakpoint
CREATE TABLE `openings` (
	`project` text NOT NULL,
	`file` text NOT NULL,
	`keys` text NOT NULL,
	`tree` text,
	`at` integer NOT NULL,
	CONSTRAINT `openings_pk` PRIMARY KEY(`project`, `file`)
);
--> statement-breakpoint
CREATE TABLE `targets` (
	`target_id` integer PRIMARY KEY AUTOINCREMENT,
	`project` text NOT NULL,
	`route` text NOT NULL,
	`design_file` text NOT NULL,
	`design_node` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);--> statement-breakpoint
CREATE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,`right_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `targets_ref` ON `targets` (`project`,`route`,`design_file`,`design_node`);