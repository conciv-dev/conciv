ALTER TABLE `settings` ADD `wrapper_open_cost` real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `wrapper_extend_cost` real DEFAULT 0.5 NOT NULL;--> statement-breakpoint
DROP INDEX `settings_content`;--> statement-breakpoint
CREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`wrapper_open_cost`,`wrapper_extend_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_mint`,`band_retire`);
