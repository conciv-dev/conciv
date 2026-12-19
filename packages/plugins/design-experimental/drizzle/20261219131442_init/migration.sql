CREATE TABLE `ballots` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`node_model` text NOT NULL,
	`node_key` text NOT NULL,
	`candidate_model` text NOT NULL,
	`candidate_key` text NOT NULL,
	`total` real NOT NULL,
	`terms` text NOT NULL,
	`won` integer NOT NULL,
	CONSTRAINT `fk_ballots_target_targets_id_fk` FOREIGN KEY (`target`) REFERENCES `targets`(`id`)
);
--> statement-breakpoint
CREATE TABLE `edges` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`node_model` text NOT NULL,
	`node_key` text NOT NULL,
	`state` text,
	`runs` integer NOT NULL,
	`missing` integer NOT NULL,
	`listed` integer NOT NULL,
	`kind` text,
	`right_model` text,
	`right_key` text,
	`cardinality` text,
	`confidence` real,
	`margin` real,
	`pinned` integer,
	`reason` text,
	`moved` text,
	CONSTRAINT `fk_edges_target_targets_id_fk` FOREIGN KEY (`target`) REFERENCES `targets`(`id`)
);
--> statement-breakpoint
CREATE TABLE `openings` (
	`file` text PRIMARY KEY,
	`keys` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `targets` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`project` text NOT NULL,
	`route` text NOT NULL,
	`design_file` text NOT NULL,
	`design_node` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ballots_revision` ON `ballots` (`target`,`revision`,`node_key`);--> statement-breakpoint
CREATE INDEX `edges_revision` ON `edges` (`target`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `targets_ref` ON `targets` (`project`,`route`,`design_file`,`design_node`);