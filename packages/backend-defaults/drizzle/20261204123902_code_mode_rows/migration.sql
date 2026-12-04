CREATE TABLE `chat_activities` (
	`thread_id` text NOT NULL,
	`position` integer NOT NULL,
	`record_json` text NOT NULL,
	CONSTRAINT `chat_activities_pk` PRIMARY KEY(`thread_id`, `position`)
);
--> statement-breakpoint
ALTER TABLE `job` ADD `detail` text;--> statement-breakpoint
ALTER TABLE `job` ADD `read_at` integer;