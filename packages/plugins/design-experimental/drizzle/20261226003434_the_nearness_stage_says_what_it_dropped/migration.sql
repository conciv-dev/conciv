CREATE TABLE `culled` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`left_key` text NOT NULL,
	`candidate_key` text NOT NULL,
	`promise` real NOT NULL,
	`terms` text NOT NULL,
	`rank` integer NOT NULL,
	`cutoff` real NOT NULL,
	`kept` integer NOT NULL,
	`considered` integer NOT NULL,
	`dropped` integer NOT NULL,
	CONSTRAINT `fk_culled_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),
	CONSTRAINT `fk_culled_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `culled_pair` ON `culled` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);--> statement-breakpoint
CREATE INDEX `culled_revision` ON `culled` (`revision`);