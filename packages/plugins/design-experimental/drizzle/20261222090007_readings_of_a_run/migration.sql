CREATE TABLE `readings` (
	`run_id` integer PRIMARY KEY,
	`measured` text,
	`unserved` text NOT NULL,
	`probes` integer NOT NULL,
	`bytes` integer NOT NULL,
	`reclaimed` integer,
	`at` integer NOT NULL,
	CONSTRAINT `fk_readings_run_id_runs_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`run_id`),
	CONSTRAINT "readings_reclaimed" CHECK(("measured" is null) = ("reclaimed" is not null))
);
--> statement-breakpoint
CREATE INDEX `readings_at` ON `readings` (`at`);