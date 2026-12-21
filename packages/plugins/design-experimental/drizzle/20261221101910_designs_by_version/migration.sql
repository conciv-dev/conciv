PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_designs` (
	`file` text NOT NULL,
	`node` text NOT NULL,
	`version` text,
	`document` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`)
);
--> statement-breakpoint
INSERT INTO `__new_designs`(`file`, `node`, `version`, `document`, `at`) SELECT `file`, `node`, `version`, `document`, `at` FROM `designs`;--> statement-breakpoint
DROP TABLE `designs`;--> statement-breakpoint
ALTER TABLE `__new_designs` RENAME TO `designs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;