CREATE TABLE `objects` (
	`object_id` text NOT NULL UNIQUE,
	`target_id` integer NOT NULL,
	`model` text NOT NULL,
	`key` text NOT NULL,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	CONSTRAINT `objects_pk` PRIMARY KEY(`target_id`, `model`, `key`),
	CONSTRAINT `fk_objects_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)
);
--> statement-breakpoint
CREATE TABLE `observations` (
	`object_id` text NOT NULL,
	`revision` text NOT NULL,
	`observation` text NOT NULL,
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
	CONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`)
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`run_id` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` text NOT NULL,
	`observation` text NOT NULL,
	`route` text NOT NULL,
	`design_file` text NOT NULL,
	`design_node` text NOT NULL,
	`design_hash` text NOT NULL,
	`strategy_nearness` text NOT NULL,
	`strategy_assignment` text NOT NULL,
	`strategy_text` text NOT NULL,
	`strategy_structure` text NOT NULL,
	`channel_order` text NOT NULL,
	`alignment_px` real NOT NULL,
	`placement_percent_of_separation` text NOT NULL,
	`length_px` real NOT NULL,
	`angle_degrees` real NOT NULL,
	`area_overlap_percent` text NOT NULL,
	`flat_area_delta_e2000` real NOT NULL,
	`provisional_text_and_edge_delta_e2000` real NOT NULL,
	`grouping_wins_by_ratio` text NOT NULL,
	`outranked_by` text NOT NULL,
	`pairing_nearest_ratio` real NOT NULL,
	`missing_cost` real NOT NULL,
	`extra_cost` real NOT NULL,
	`report_when_expected_by_chance_below` real NOT NULL,
	`band_incumbent` real NOT NULL,
	`band_margin` real NOT NULL,
	`band_mint` integer NOT NULL,
	`band_retire` integer NOT NULL,
	`design_ms` integer NOT NULL,
	`measure_ms` integer NOT NULL,
	`pair_ms` integer NOT NULL,
	`total_ms` integer NOT NULL,
	`trace_id` text,
	`at` integer NOT NULL,
	CONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)
);
--> statement-breakpoint
DROP INDEX IF EXISTS `ballots_pair`;--> statement-breakpoint
DROP INDEX IF EXISTS `edges_pair`;--> statement-breakpoint
CREATE UNIQUE INDEX `runs_at` ON `runs` (`target_id`,`revision`,`observation`);--> statement-breakpoint
DROP TABLE `ballots`;--> statement-breakpoint
DROP TABLE `edges`;