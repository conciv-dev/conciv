ALTER TABLE `observations` ADD `width_from_edge` text DEFAULT 'range' NOT NULL;--> statement-breakpoint
ALTER TABLE `observations` ADD `width_to_edge` text DEFAULT 'range' NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `width_probes` integer DEFAULT 0 NOT NULL;