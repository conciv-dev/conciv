ALTER TABLE `runs` ADD `pairs_matched` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `pairs_tentative` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `pairs_lost` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `pairs_orphaned` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `deltas_reported` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `deltas_honoured` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `deltas_violated` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `deltas_advisory` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `scored_pins` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `scored_unpaired` integer;