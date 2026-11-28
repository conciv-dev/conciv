CREATE TABLE `check_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`source` text NOT NULL,
	`session` text NOT NULL,
	`frames` text NOT NULL,
	`round` integer NOT NULL,
	`at` integer NOT NULL,
	`fields` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `check_log_source` ON `check_log` (`source`,`session`);