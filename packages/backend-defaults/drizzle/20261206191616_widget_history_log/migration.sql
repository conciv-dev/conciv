CREATE TABLE `widget_history_command` (
	`widget` text NOT NULL,
	`tab` text NOT NULL,
	`seq` integer NOT NULL,
	`command` text NOT NULL,
	CONSTRAINT `widget_history_command_pk` PRIMARY KEY(`widget`, `tab`, `seq`),
	CONSTRAINT `fk_widget_history_command_widget_tab_widget_history_widget_tab_fk` FOREIGN KEY (`widget`,`tab`) REFERENCES `widget_history`(`widget`,`tab`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `widget_history` DROP COLUMN `value`;