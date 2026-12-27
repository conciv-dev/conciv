CREATE TABLE `designs` (
	`file` text NOT NULL,
	`node` text NOT NULL,
	`version` text,
	`document` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`)
);
