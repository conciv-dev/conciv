CREATE TABLE `check_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`source` text NOT NULL,
	`session` text NOT NULL,
	`frames` text NOT NULL,
	`round` integer NOT NULL,
	`at` integer NOT NULL,
	`fields` text NOT NULL,
	`image_mismatch` text
);
--> statement-breakpoint
CREATE TABLE `component_flags` (
	`project` text NOT NULL,
	`component_id` text NOT NULL,
	`flag` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `component_flags_pk` PRIMARY KEY(`project`, `component_id`)
);
--> statement-breakpoint
CREATE TABLE `component_scans` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`project` text NOT NULL,
	`tree` text NOT NULL,
	`fingerprint` text NOT NULL,
	`modules` integer NOT NULL,
	`components` integer NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `component_sites` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`project` text NOT NULL,
	`tree` text NOT NULL,
	`component_id` text NOT NULL,
	`file` text NOT NULL,
	`line` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `components` (
	`project` text NOT NULL,
	`tree` text NOT NULL,
	`id` text NOT NULL,
	`names` text NOT NULL,
	`file` text NOT NULL,
	`pkg` text,
	`version` text,
	`specifier` text NOT NULL,
	`renders` integer NOT NULL,
	`framework` text,
	`sentence` text,
	`props` text NOT NULL,
	`usage` text,
	`story` text,
	`line_start` integer NOT NULL,
	`line_end` integer NOT NULL,
	`imports` integer NOT NULL,
	`preview_error` text,
	`scanned_at` integer NOT NULL,
	CONSTRAINT `components_pk` PRIMARY KEY(`project`, `tree`, `id`)
);
--> statement-breakpoint
CREATE INDEX `check_log_source` ON `check_log` (`source`,`session`);--> statement-breakpoint
CREATE INDEX `component_scans_tree` ON `component_scans` (`project`,`tree`);--> statement-breakpoint
CREATE INDEX `component_sites_component` ON `component_sites` (`project`,`tree`,`component_id`);