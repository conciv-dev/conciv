CREATE TABLE `widget_history` (
	`widget` text NOT NULL,
	`tab` text NOT NULL,
	`value` text NOT NULL,
	`writer` text NOT NULL,
	`seen_at` integer NOT NULL,
	CONSTRAINT `widget_history_pk` PRIMARY KEY(`widget`, `tab`)
);
--> statement-breakpoint
CREATE INDEX `widget_history_widget_seen_idx` ON `widget_history` (`widget`,`seen_at`);--> statement-breakpoint
CREATE INDEX `widget_history_seen_idx` ON `widget_history` (`seen_at`);