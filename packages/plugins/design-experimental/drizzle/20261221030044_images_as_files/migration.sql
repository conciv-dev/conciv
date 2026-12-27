CREATE TABLE `images` (
	`digest` text PRIMARY KEY,
	`bytes` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`at` integer NOT NULL
);
