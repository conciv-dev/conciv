CREATE TABLE `settings` (
	`settings_id` text PRIMARY KEY,
	`strategy_nearness` text NOT NULL,
	`strategy_assignment` text NOT NULL,
	`strategy_text` text NOT NULL,
	`strategy_structure` text NOT NULL,
	`channel_order` text NOT NULL,
	`alignment_px` real NOT NULL,
	`placement_percent_of_separation` text NOT NULL,
	`length_px` real NOT NULL,
	`angle_degrees` real NOT NULL,
	`area_overlap_percent` text NOT NULL,
	`flat_area_delta_e2000` real NOT NULL,
	`provisional_text_and_edge_delta_e2000` real NOT NULL,
	`grouping_wins_by_ratio` text NOT NULL,
	`outranked_by` text NOT NULL,
	`pairing_nearest_ratio` real NOT NULL,
	`missing_cost` real NOT NULL,
	`extra_cost` real NOT NULL,
	`report_when_expected_by_chance_below` real NOT NULL,
	`band_incumbent` real NOT NULL,
	`band_margin` real NOT NULL,
	`band_mint` integer NOT NULL,
	`band_retire` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_mint`,`band_retire`);--> statement-breakpoint
INSERT INTO `settings` (`settings_id`, `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`) SELECT 'carried:' || MIN(`run_id`), `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire` FROM `runs` GROUP BY `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_runs` (
	`run_id` integer PRIMARY KEY AUTOINCREMENT,
	`target_id` integer NOT NULL,
	`settings_id` text NOT NULL,
	`observation` text NOT NULL,
	`design_hash` text NOT NULL,
	`page_hash` text NOT NULL,
	`pairs_matched` integer DEFAULT 0 NOT NULL,
	`pairs_tentative` integer DEFAULT 0 NOT NULL,
	`pairs_lost` integer DEFAULT 0 NOT NULL,
	`pairs_orphaned` integer DEFAULT 0 NOT NULL,
	`deltas_reported` integer,
	`deltas_honoured` integer,
	`deltas_violated` integer,
	`deltas_advisory` integer,
	`scored_pins` integer,
	`scored_unpaired` integer,
	`design_ms` integer NOT NULL,
	`measure_ms` integer NOT NULL,
	`pair_ms` integer NOT NULL,
	`total_ms` integer NOT NULL,
	`trace_id` text,
	`width_probes` integer,
	`at` integer NOT NULL,
	CONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),
	CONSTRAINT `fk_runs_settings_id_settings_settings_id_fk` FOREIGN KEY (`settings_id`) REFERENCES `settings`(`settings_id`)
);
--> statement-breakpoint
INSERT INTO `__new_runs`(`run_id`, `target_id`, `settings_id`, `observation`, `design_hash`, `page_hash`, `pairs_matched`, `pairs_tentative`, `pairs_lost`, `pairs_orphaned`, `deltas_reported`, `deltas_honoured`, `deltas_violated`, `deltas_advisory`, `scored_pins`, `scored_unpaired`, `design_ms`, `measure_ms`, `pair_ms`, `total_ms`, `trace_id`, `width_probes`, `at`) SELECT `runs`.`run_id`, `runs`.`target_id`, `settings`.`settings_id`, `runs`.`observation`, `runs`.`design_hash`, `runs`.`page_hash`, `runs`.`pairs_matched`, `runs`.`pairs_tentative`, `runs`.`pairs_lost`, `runs`.`pairs_orphaned`, `runs`.`deltas_reported`, `runs`.`deltas_honoured`, `runs`.`deltas_violated`, `runs`.`deltas_advisory`, `runs`.`scored_pins`, `runs`.`scored_unpaired`, `runs`.`design_ms`, `runs`.`measure_ms`, `runs`.`pair_ms`, `runs`.`total_ms`, `runs`.`trace_id`, `runs`.`width_probes`, `runs`.`at` FROM `runs` INNER JOIN `settings` ON `settings`.`strategy_nearness` = `runs`.`strategy_nearness` AND `settings`.`strategy_assignment` = `runs`.`strategy_assignment` AND `settings`.`strategy_text` = `runs`.`strategy_text` AND `settings`.`strategy_structure` = `runs`.`strategy_structure` AND `settings`.`channel_order` = `runs`.`channel_order` AND `settings`.`alignment_px` = `runs`.`alignment_px` AND `settings`.`placement_percent_of_separation` = `runs`.`placement_percent_of_separation` AND `settings`.`length_px` = `runs`.`length_px` AND `settings`.`angle_degrees` = `runs`.`angle_degrees` AND `settings`.`area_overlap_percent` = `runs`.`area_overlap_percent` AND `settings`.`flat_area_delta_e2000` = `runs`.`flat_area_delta_e2000` AND `settings`.`provisional_text_and_edge_delta_e2000` = `runs`.`provisional_text_and_edge_delta_e2000` AND `settings`.`grouping_wins_by_ratio` = `runs`.`grouping_wins_by_ratio` AND `settings`.`outranked_by` = `runs`.`outranked_by` AND `settings`.`pairing_nearest_ratio` = `runs`.`pairing_nearest_ratio` AND `settings`.`missing_cost` = `runs`.`missing_cost` AND `settings`.`extra_cost` = `runs`.`extra_cost` AND `settings`.`report_when_expected_by_chance_below` = `runs`.`report_when_expected_by_chance_below` AND `settings`.`band_incumbent` = `runs`.`band_incumbent` AND `settings`.`band_margin` = `runs`.`band_margin` AND `settings`.`band_mint` = `runs`.`band_mint` AND `settings`.`band_retire` = `runs`.`band_retire`;--> statement-breakpoint
DROP TABLE `runs`;--> statement-breakpoint
ALTER TABLE `__new_runs` RENAME TO `runs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;