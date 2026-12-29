import type {MigrationMeta} from 'drizzle-orm/migrator'

export const migrations: MigrationMeta[] = [
  {
    "sql": [
      "CREATE TABLE `ballots` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`score` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`won` integer NOT NULL,\n\tCONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE TABLE `edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`right_key` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`cardinality` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_key\" is null and \"cardinality\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_key\" is not null and \"cardinality\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nCREATE TABLE `openings` (\n\t`project` text NOT NULL,\n\t`file` text NOT NULL,\n\t`keys` text NOT NULL,\n\t`tree` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `openings_pk` PRIMARY KEY(`project`, `file`)\n);\n",
      "\nCREATE TABLE `targets` (\n\t`target_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`project` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL\n);\n",
      "\nCREATE UNIQUE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce(\"right_key\", ''));",
      "\nCREATE UNIQUE INDEX `targets_ref` ON `targets` (`project`,`route`,`design_file`,`design_node`);"
    ],
    "bps": true,
    "folderMillis": 1797700958000,
    "hash": "d8674683e827d7e2821eb84a8f01896bee67ac7d662243e4231b0409453479cf",
    "name": "20261219172238_init"
  },
  {
    "sql": [
      "UPDATE `edges` SET `moved_from` = NULL, `moved_why` = NULL WHERE `moved_from` IS NOT NULL OR `moved_why` IS NOT NULL;\n"
    ],
    "bps": true,
    "folderMillis": 1797715401000,
    "hash": "8df88508534153541fcd22617ffef469ed759b24ca4ca257ae0cdaf48badfdd8",
    "name": "20261219212321_moved_json"
  },
  {
    "sql": [
      "CREATE TABLE `designs` (\n\t`file` text NOT NULL,\n\t`node` text NOT NULL,\n\t`version` text,\n\t`document` text NOT NULL,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`)\n);\n"
    ],
    "bps": true,
    "folderMillis": 1797760045000,
    "hash": "67cf8d821181369242b97912b2036b6400aacb8038c7464c186fa8790edbb12a",
    "name": "20261220094725_designs_cache"
  },
  {
    "sql": [
      "ALTER TABLE `targets` ADD `fingerprints` text;"
    ],
    "bps": true,
    "folderMillis": 1797764122000,
    "hash": "438e0bb56a2493341c7d3d9355f6c23735c2bcefed33414c1d3a7e1fe3c3f16c",
    "name": "20261220105522_target_fingerprints"
  },
  {
    "sql": [
      "CREATE TABLE `objects` (\n\t`object_id` text NOT NULL UNIQUE,\n\t`target_id` integer NOT NULL,\n\t`model` text NOT NULL,\n\t`key` text NOT NULL,\n\t`first_seen` integer NOT NULL,\n\t`last_seen` integer NOT NULL,\n\tCONSTRAINT `objects_pk` PRIMARY KEY(`target_id`, `model`, `key`),\n\tCONSTRAINT `fk_objects_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE TABLE `observations` (\n\t`object_id` text NOT NULL,\n\t`revision` text NOT NULL,\n\t`observation` text NOT NULL,\n\t`parent_key` text,\n\t`name` text,\n\t`box_x` real,\n\t`box_y` real,\n\t`box_w` real,\n\t`box_h` real,\n\t`text` text,\n\t`fingerprint` text,\n\t`unit_key` text,\n\t`facts` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`, `observation`),\n\tCONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`)\n);\n",
      "\nCREATE TABLE `runs` (\n\t`run_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` text NOT NULL,\n\t`observation` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL,\n\t`design_hash` text NOT NULL,\n\t`strategy_nearness` text NOT NULL,\n\t`strategy_assignment` text NOT NULL,\n\t`strategy_text` text NOT NULL,\n\t`strategy_structure` text NOT NULL,\n\t`channel_order` text NOT NULL,\n\t`alignment_px` real NOT NULL,\n\t`placement_percent_of_separation` text NOT NULL,\n\t`length_px` real NOT NULL,\n\t`angle_degrees` real NOT NULL,\n\t`area_overlap_percent` text NOT NULL,\n\t`flat_area_delta_e2000` real NOT NULL,\n\t`provisional_text_and_edge_delta_e2000` real NOT NULL,\n\t`grouping_wins_by_ratio` text NOT NULL,\n\t`outranked_by` text NOT NULL,\n\t`pairing_nearest_ratio` real NOT NULL,\n\t`missing_cost` real NOT NULL,\n\t`extra_cost` real NOT NULL,\n\t`report_when_expected_by_chance_below` real NOT NULL,\n\t`band_incumbent` real NOT NULL,\n\t`band_margin` real NOT NULL,\n\t`band_mint` integer NOT NULL,\n\t`band_retire` integer NOT NULL,\n\t`design_ms` integer NOT NULL,\n\t`measure_ms` integer NOT NULL,\n\t`pair_ms` integer NOT NULL,\n\t`total_ms` integer NOT NULL,\n\t`trace_id` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nDROP INDEX IF EXISTS `ballots_pair`;",
      "\nDROP INDEX IF EXISTS `edges_pair`;",
      "\nCREATE UNIQUE INDEX `runs_at` ON `runs` (`target_id`,`revision`,`observation`);",
      "\nDROP TABLE `ballots`;",
      "\nDROP TABLE `edges`;"
    ],
    "bps": true,
    "folderMillis": 1797813450000,
    "hash": "a5ed587b8a01774e4cc293a1e94fe07e44703c805cb5cccf7db927efb61a5508",
    "name": "20261221003730_node_tables"
  },
  {
    "sql": [
      "CREATE TABLE `ballots` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` text NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`score` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`won` integer NOT NULL,\n\tCONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE TABLE `edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` text NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`left_key` text NOT NULL,\n\t`right_key` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_key\" is null and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_key\" is not null and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nCREATE UNIQUE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce(\"right_key\", ''));"
    ],
    "bps": true,
    "folderMillis": 1797813462000,
    "hash": "f0f5f3330d548474e7295bcd6d6747e6ba11503837b257412c70e1d48f490cd6",
    "name": "20261221003742_edges_on_objects"
  },
  {
    "sql": [
      "DROP INDEX IF EXISTS `runs_at`;",
      "\nDROP TABLE `runs`;",
      "\nALTER TABLE `openings` DROP COLUMN `tree`;"
    ],
    "bps": true,
    "folderMillis": 1797814331000,
    "hash": "c588854399f434e3a1cdef33229759f415ea7974094c90cea15d0368546a8392",
    "name": "20261221005211_drop_runs"
  },
  {
    "sql": [
      "CREATE TABLE `runs` (\n\t`run_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` text NOT NULL,\n\t`observation` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL,\n\t`design_hash` text NOT NULL,\n\t`page_hash` text NOT NULL,\n\t`strategy_nearness` text NOT NULL,\n\t`strategy_assignment` text NOT NULL,\n\t`strategy_text` text NOT NULL,\n\t`strategy_structure` text NOT NULL,\n\t`channel_order` text NOT NULL,\n\t`alignment_px` real NOT NULL,\n\t`placement_percent_of_separation` text NOT NULL,\n\t`length_px` real NOT NULL,\n\t`angle_degrees` real NOT NULL,\n\t`area_overlap_percent` text NOT NULL,\n\t`flat_area_delta_e2000` real NOT NULL,\n\t`provisional_text_and_edge_delta_e2000` real NOT NULL,\n\t`grouping_wins_by_ratio` text NOT NULL,\n\t`outranked_by` text NOT NULL,\n\t`pairing_nearest_ratio` real NOT NULL,\n\t`missing_cost` real NOT NULL,\n\t`extra_cost` real NOT NULL,\n\t`report_when_expected_by_chance_below` real NOT NULL,\n\t`band_incumbent` real NOT NULL,\n\t`band_margin` real NOT NULL,\n\t`band_mint` integer NOT NULL,\n\t`band_retire` integer NOT NULL,\n\t`design_ms` integer NOT NULL,\n\t`measure_ms` integer NOT NULL,\n\t`pair_ms` integer NOT NULL,\n\t`total_ms` integer NOT NULL,\n\t`trace_id` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE UNIQUE INDEX `runs_at` ON `runs` (`target_id`,`revision`,`observation`);"
    ],
    "bps": true,
    "folderMillis": 1797814338000,
    "hash": "c78bf295b468168148ac4930d4ef322d2526bf1d7c1870bd87bd3775d93815f4",
    "name": "20261221005218_runs_with_page_hash"
  },
  {
    "sql": [
      "DROP INDEX IF EXISTS `runs_at`;"
    ],
    "bps": true,
    "folderMillis": 1797814628000,
    "hash": "b6e8adfa2de7452e42329a22d7ae6783f866fb5f8c3b1c786c2e5890cefc07ee",
    "name": "20261221005708_run_id_is_the_revision"
  },
  {
    "sql": [
      "ALTER TABLE `runs` DROP COLUMN `revision`;"
    ],
    "bps": true,
    "folderMillis": 1797815063000,
    "hash": "adfdd944e5b99665147ec436b6bfdf8227d1a5cb9a80ae5ed3643f16f53bcef8",
    "name": "20261221010423_run_id_only"
  },
  {
    "sql": [
      "CREATE TABLE `images` (\n\t`digest` text PRIMARY KEY,\n\t`bytes` integer NOT NULL,\n\t`width` integer NOT NULL,\n\t`height` integer NOT NULL,\n\t`at` integer NOT NULL\n);\n"
    ],
    "bps": true,
    "folderMillis": 1797822044000,
    "hash": "c00412d7de7f50da36b19a8c5cc710188c7c96930dd482b969aabd2c5798f699",
    "name": "20261221030044_images_as_files"
  },
  {
    "sql": [
      "ALTER TABLE `runs` ADD `pairs_matched` integer DEFAULT 0 NOT NULL;",
      "\nALTER TABLE `runs` ADD `pairs_tentative` integer DEFAULT 0 NOT NULL;",
      "\nALTER TABLE `runs` ADD `pairs_lost` integer DEFAULT 0 NOT NULL;",
      "\nALTER TABLE `runs` ADD `pairs_orphaned` integer DEFAULT 0 NOT NULL;",
      "\nALTER TABLE `runs` ADD `deltas_reported` integer;",
      "\nALTER TABLE `runs` ADD `deltas_honoured` integer;",
      "\nALTER TABLE `runs` ADD `deltas_violated` integer;",
      "\nALTER TABLE `runs` ADD `deltas_advisory` integer;",
      "\nALTER TABLE `runs` ADD `scored_pins` integer;",
      "\nALTER TABLE `runs` ADD `scored_unpaired` integer;"
    ],
    "bps": true,
    "folderMillis": 1797822300000,
    "hash": "a19ab065ba88e26b17e3853032672de5a8663e398737df75ff825683d218c3cd",
    "name": "20261221030500_run_outcome_counts"
  },
  {
    "sql": [
      "DROP TABLE `observations`;"
    ],
    "bps": true,
    "folderMillis": 1797845784000,
    "hash": "83c9a7eb283bbb70215a4456f93cfa5b489f98e5c2d7cf2de64b9dcba10cadef",
    "name": "20261221093624_drop_observations"
  },
  {
    "sql": [
      "CREATE TABLE `observations` (\n\t`object_id` text NOT NULL,\n\t`revision` text NOT NULL,\n\t`observation` text NOT NULL,\n\t`width` integer NOT NULL,\n\t`width_from` integer NOT NULL,\n\t`width_to` integer NOT NULL,\n\t`parent_key` text,\n\t`name` text,\n\t`box_x` real,\n\t`box_y` real,\n\t`box_w` real,\n\t`box_h` real,\n\t`text` text,\n\t`fingerprint` text,\n\t`unit_key` text,\n\t`facts` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`, `observation`),\n\tCONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`)\n);\n"
    ],
    "bps": true,
    "folderMillis": 1797845790000,
    "hash": "5eee89eda749500a7250d5f5e4016103a15893ad63b8ad9eeaf2a2157d9f7639",
    "name": "20261221093630_observations_by_interval"
  },
  {
    "sql": [
      "PRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_designs` (\n\t`file` text NOT NULL,\n\t`node` text NOT NULL,\n\t`version` text,\n\t`document` text NOT NULL,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`)\n);\n",
      "\nINSERT INTO `__new_designs`(`file`, `node`, `version`, `document`, `at`) SELECT `file`, `node`, `version`, `document`, `at` FROM `designs`;",
      "\nDROP TABLE `designs`;",
      "\nALTER TABLE `__new_designs` RENAME TO `designs`;",
      "\nPRAGMA foreign_keys=ON;"
    ],
    "bps": true,
    "folderMillis": 1797848350000,
    "hash": "0ef9295c298f0da5df1fa209771535ea36793075b2f0004f3326b52b8be22aa3",
    "name": "20261221101910_designs_by_version"
  },
  {
    "sql": [
      "ALTER TABLE `observations` ADD `width_from_edge` text DEFAULT 'range' NOT NULL;",
      "\nALTER TABLE `observations` ADD `width_to_edge` text DEFAULT 'range' NOT NULL;",
      "\nALTER TABLE `runs` ADD `width_probes` integer DEFAULT 0 NOT NULL;"
    ],
    "bps": true,
    "folderMillis": 1797850547000,
    "hash": "bf2f531b92c03fbe8a3608e45a8091d9a990d87064185b6321b5c73eb6386293",
    "name": "20261221105547_observation_boundary_kinds"
  },
  {
    "sql": [
      "PRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_runs` (\n\t`run_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`observation` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL,\n\t`design_hash` text NOT NULL,\n\t`page_hash` text NOT NULL,\n\t`strategy_nearness` text NOT NULL,\n\t`strategy_assignment` text NOT NULL,\n\t`strategy_text` text NOT NULL,\n\t`strategy_structure` text NOT NULL,\n\t`channel_order` text NOT NULL,\n\t`alignment_px` real NOT NULL,\n\t`placement_percent_of_separation` text NOT NULL,\n\t`length_px` real NOT NULL,\n\t`angle_degrees` real NOT NULL,\n\t`area_overlap_percent` text NOT NULL,\n\t`flat_area_delta_e2000` real NOT NULL,\n\t`provisional_text_and_edge_delta_e2000` real NOT NULL,\n\t`grouping_wins_by_ratio` text NOT NULL,\n\t`outranked_by` text NOT NULL,\n\t`pairing_nearest_ratio` real NOT NULL,\n\t`missing_cost` real NOT NULL,\n\t`extra_cost` real NOT NULL,\n\t`report_when_expected_by_chance_below` real NOT NULL,\n\t`band_incumbent` real NOT NULL,\n\t`band_margin` real NOT NULL,\n\t`band_mint` integer NOT NULL,\n\t`band_retire` integer NOT NULL,\n\t`pairs_matched` integer DEFAULT 0 NOT NULL,\n\t`pairs_tentative` integer DEFAULT 0 NOT NULL,\n\t`pairs_lost` integer DEFAULT 0 NOT NULL,\n\t`pairs_orphaned` integer DEFAULT 0 NOT NULL,\n\t`deltas_reported` integer,\n\t`deltas_honoured` integer,\n\t`deltas_violated` integer,\n\t`deltas_advisory` integer,\n\t`scored_pins` integer,\n\t`scored_unpaired` integer,\n\t`design_ms` integer NOT NULL,\n\t`measure_ms` integer NOT NULL,\n\t`pair_ms` integer NOT NULL,\n\t`total_ms` integer NOT NULL,\n\t`trace_id` text,\n\t`width_probes` integer,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nINSERT INTO `__new_runs`(`run_id`, `target_id`, `observation`, `route`, `design_file`, `design_node`, `design_hash`, `page_hash`, `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`, `pairs_matched`, `pairs_tentative`, `pairs_lost`, `pairs_orphaned`, `deltas_reported`, `deltas_honoured`, `deltas_violated`, `deltas_advisory`, `scored_pins`, `scored_unpaired`, `design_ms`, `measure_ms`, `pair_ms`, `total_ms`, `trace_id`, `width_probes`, `at`) SELECT `run_id`, `target_id`, `observation`, `route`, `design_file`, `design_node`, `design_hash`, `page_hash`, `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`, `pairs_matched`, `pairs_tentative`, `pairs_lost`, `pairs_orphaned`, `deltas_reported`, `deltas_honoured`, `deltas_violated`, `deltas_advisory`, `scored_pins`, `scored_unpaired`, `design_ms`, `measure_ms`, `pair_ms`, `total_ms`, `trace_id`, `width_probes`, `at` FROM `runs`;",
      "\nDROP TABLE `runs`;",
      "\nALTER TABLE `__new_runs` RENAME TO `runs`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nUPDATE `runs` SET `width_probes` = NULL WHERE `width_probes` = 0;"
    ],
    "bps": true,
    "folderMillis": 1797850873000,
    "hash": "d6da0419ad5a7bec23e3b65a52cfb735f57316cace360a6ec1c935adf0813ec3",
    "name": "20261221110113_probes_absent_is_not_zero"
  },
  {
    "sql": [
      "PRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_ballots` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`score` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`won` integer NOT NULL,\n\tCONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_ballots_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)\n);\n",
      "\nINSERT INTO `__new_ballots`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_key`, `candidate_key`, `score`, `terms`, `won`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_key`, `candidate_key`, `score`, `terms`, `won` FROM `ballots`;",
      "\nDROP TABLE `ballots`;",
      "\nALTER TABLE `__new_ballots` RENAME TO `ballots`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`left_key` text NOT NULL,\n\t`right_key` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_key\" is null and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_key\" is not null and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nINSERT INTO `__new_edges`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why` FROM `edges`;",
      "\nDROP TABLE `edges`;",
      "\nALTER TABLE `__new_edges` RENAME TO `edges`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_observations` (\n\t`object_id` text NOT NULL,\n\t`revision` integer NOT NULL,\n\t`observation` text NOT NULL,\n\t`width` integer NOT NULL,\n\t`width_from` integer NOT NULL,\n\t`width_to` integer NOT NULL,\n\t`width_from_edge` text DEFAULT 'range' NOT NULL,\n\t`width_to_edge` text DEFAULT 'range' NOT NULL,\n\t`parent_key` text,\n\t`name` text,\n\t`box_x` real,\n\t`box_y` real,\n\t`box_w` real,\n\t`box_h` real,\n\t`text` text,\n\t`fingerprint` text,\n\t`unit_key` text,\n\t`facts` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`, `observation`),\n\tCONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_observations_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)\n);\n",
      "\nINSERT INTO `__new_observations`(`object_id`, `revision`, `observation`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `unit_key`, `facts`, `at`) SELECT `object_id`, `revision`, `observation`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `unit_key`, `facts`, `at` FROM `observations`;",
      "\nDROP TABLE `observations`;",
      "\nALTER TABLE `__new_observations` RENAME TO `observations`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_designs` (\n\t`file` text NOT NULL,\n\t`node` text NOT NULL,\n\t`version` text,\n\t`document` text NOT NULL,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`)\n);\n",
      "\nINSERT INTO `__new_designs`(`file`, `node`, `version`, `document`, `at`) SELECT `file`, `node`, `version`, `document`, `at` FROM `designs`;",
      "\nDROP TABLE `designs`;",
      "\nALTER TABLE `__new_designs` RENAME TO `designs`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nCREATE UNIQUE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce(\"right_key\", ''));"
    ],
    "bps": true,
    "folderMillis": 1797856122000,
    "hash": "20e90818cd08f1dc7a2e7c4b7cc7b970e4ddfb0796afbba673bfc82a0ebc9d76",
    "name": "20261221122842_revision_is_a_run"
  },
  {
    "sql": [
      "CREATE TABLE `settings` (\n\t`settings_id` text PRIMARY KEY,\n\t`strategy_nearness` text NOT NULL,\n\t`strategy_assignment` text NOT NULL,\n\t`strategy_text` text NOT NULL,\n\t`strategy_structure` text NOT NULL,\n\t`channel_order` text NOT NULL,\n\t`alignment_px` real NOT NULL,\n\t`placement_percent_of_separation` text NOT NULL,\n\t`length_px` real NOT NULL,\n\t`angle_degrees` real NOT NULL,\n\t`area_overlap_percent` text NOT NULL,\n\t`flat_area_delta_e2000` real NOT NULL,\n\t`provisional_text_and_edge_delta_e2000` real NOT NULL,\n\t`grouping_wins_by_ratio` text NOT NULL,\n\t`outranked_by` text NOT NULL,\n\t`pairing_nearest_ratio` real NOT NULL,\n\t`missing_cost` real NOT NULL,\n\t`extra_cost` real NOT NULL,\n\t`report_when_expected_by_chance_below` real NOT NULL,\n\t`band_incumbent` real NOT NULL,\n\t`band_margin` real NOT NULL,\n\t`band_mint` integer NOT NULL,\n\t`band_retire` integer NOT NULL\n);\n",
      "\nCREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_mint`,`band_retire`);",
      "\nINSERT INTO `settings` (`settings_id`, `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`) SELECT 'carried:' || MIN(`run_id`), `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire` FROM `runs` GROUP BY `strategy_nearness`, `strategy_assignment`, `strategy_text`, `strategy_structure`, `channel_order`, `alignment_px`, `placement_percent_of_separation`, `length_px`, `angle_degrees`, `area_overlap_percent`, `flat_area_delta_e2000`, `provisional_text_and_edge_delta_e2000`, `grouping_wins_by_ratio`, `outranked_by`, `pairing_nearest_ratio`, `missing_cost`, `extra_cost`, `report_when_expected_by_chance_below`, `band_incumbent`, `band_margin`, `band_mint`, `band_retire`;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_runs` (\n\t`run_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`settings_id` text NOT NULL,\n\t`observation` text NOT NULL,\n\t`design_hash` text NOT NULL,\n\t`page_hash` text NOT NULL,\n\t`pairs_matched` integer DEFAULT 0 NOT NULL,\n\t`pairs_tentative` integer DEFAULT 0 NOT NULL,\n\t`pairs_lost` integer DEFAULT 0 NOT NULL,\n\t`pairs_orphaned` integer DEFAULT 0 NOT NULL,\n\t`deltas_reported` integer,\n\t`deltas_honoured` integer,\n\t`deltas_violated` integer,\n\t`deltas_advisory` integer,\n\t`scored_pins` integer,\n\t`scored_unpaired` integer,\n\t`design_ms` integer NOT NULL,\n\t`measure_ms` integer NOT NULL,\n\t`pair_ms` integer NOT NULL,\n\t`total_ms` integer NOT NULL,\n\t`trace_id` text,\n\t`width_probes` integer,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_runs_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_runs_settings_id_settings_settings_id_fk` FOREIGN KEY (`settings_id`) REFERENCES `settings`(`settings_id`)\n);\n",
      "\nINSERT INTO `__new_runs`(`run_id`, `target_id`, `settings_id`, `observation`, `design_hash`, `page_hash`, `pairs_matched`, `pairs_tentative`, `pairs_lost`, `pairs_orphaned`, `deltas_reported`, `deltas_honoured`, `deltas_violated`, `deltas_advisory`, `scored_pins`, `scored_unpaired`, `design_ms`, `measure_ms`, `pair_ms`, `total_ms`, `trace_id`, `width_probes`, `at`) SELECT `runs`.`run_id`, `runs`.`target_id`, `settings`.`settings_id`, `runs`.`observation`, `runs`.`design_hash`, `runs`.`page_hash`, `runs`.`pairs_matched`, `runs`.`pairs_tentative`, `runs`.`pairs_lost`, `runs`.`pairs_orphaned`, `runs`.`deltas_reported`, `runs`.`deltas_honoured`, `runs`.`deltas_violated`, `runs`.`deltas_advisory`, `runs`.`scored_pins`, `runs`.`scored_unpaired`, `runs`.`design_ms`, `runs`.`measure_ms`, `runs`.`pair_ms`, `runs`.`total_ms`, `runs`.`trace_id`, `runs`.`width_probes`, `runs`.`at` FROM `runs` INNER JOIN `settings` ON `settings`.`strategy_nearness` = `runs`.`strategy_nearness` AND `settings`.`strategy_assignment` = `runs`.`strategy_assignment` AND `settings`.`strategy_text` = `runs`.`strategy_text` AND `settings`.`strategy_structure` = `runs`.`strategy_structure` AND `settings`.`channel_order` = `runs`.`channel_order` AND `settings`.`alignment_px` = `runs`.`alignment_px` AND `settings`.`placement_percent_of_separation` = `runs`.`placement_percent_of_separation` AND `settings`.`length_px` = `runs`.`length_px` AND `settings`.`angle_degrees` = `runs`.`angle_degrees` AND `settings`.`area_overlap_percent` = `runs`.`area_overlap_percent` AND `settings`.`flat_area_delta_e2000` = `runs`.`flat_area_delta_e2000` AND `settings`.`provisional_text_and_edge_delta_e2000` = `runs`.`provisional_text_and_edge_delta_e2000` AND `settings`.`grouping_wins_by_ratio` = `runs`.`grouping_wins_by_ratio` AND `settings`.`outranked_by` = `runs`.`outranked_by` AND `settings`.`pairing_nearest_ratio` = `runs`.`pairing_nearest_ratio` AND `settings`.`missing_cost` = `runs`.`missing_cost` AND `settings`.`extra_cost` = `runs`.`extra_cost` AND `settings`.`report_when_expected_by_chance_below` = `runs`.`report_when_expected_by_chance_below` AND `settings`.`band_incumbent` = `runs`.`band_incumbent` AND `settings`.`band_margin` = `runs`.`band_margin` AND `settings`.`band_mint` = `runs`.`band_mint` AND `settings`.`band_retire` = `runs`.`band_retire`;",
      "\nDROP TABLE `runs`;",
      "\nALTER TABLE `__new_runs` RENAME TO `runs`;",
      "\nPRAGMA foreign_keys=ON;"
    ],
    "bps": true,
    "folderMillis": 1797856825000,
    "hash": "092ff76315181850f94c67e981520b4121996cb3f89ce64525cf47ce66aa4228",
    "name": "20261221124025_run_settings"
  },
  {
    "sql": [
      "ALTER TABLE `observations` ADD `appearance` text;",
      "\nALTER TABLE `targets` DROP COLUMN `fingerprints`;"
    ],
    "bps": true,
    "folderMillis": 1797858170000,
    "hash": "c8323c92c10ad472700817001be8553d7bb497011ae08fcebdd7efb52ea6e962",
    "name": "20261221130250_appearance_on_observations"
  },
  {
    "sql": [
      "ALTER TABLE `edges` ADD `cover_id` text;",
      "\nALTER TABLE `edges` ADD `cover_level` integer;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`left_key` text NOT NULL,\n\t`right_key` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\t`cover_id` text,\n\t`cover_level` integer,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT \"edges_cover\" CHECK((\"cover_id\" is null) = (\"cover_level\" is null)),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_key\" is null and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_key\" is not null and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nINSERT INTO `__new_edges`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `left_key`, `right_key`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why` FROM `edges`;",
      "\nDROP TABLE `edges`;",
      "\nALTER TABLE `__new_edges` RENAME TO `edges`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,coalesce(\"right_key\", ''));"
    ],
    "bps": true,
    "folderMillis": 1797860439000,
    "hash": "9fe0133a41f1ef44638bf7c66665e7340cde99d010fad356eedfb136c2a0169d",
    "name": "20261221134039_cover_on_edges"
  },
  {
    "sql": [
      "ALTER TABLE `settings` ADD `wrapper_open_cost` real DEFAULT 1 NOT NULL;",
      "\nALTER TABLE `settings` ADD `wrapper_extend_cost` real DEFAULT 0.5 NOT NULL;",
      "\nDROP INDEX `settings_content`;",
      "\nCREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`wrapper_open_cost`,`wrapper_extend_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_mint`,`band_retire`);\n"
    ],
    "bps": true,
    "folderMillis": 1797871342000,
    "hash": "3a273df23ee7e42eac51df286766551bef353dcbfe3c2ab4726a23dc894580ee",
    "name": "20261221164222_wrapper_costs"
  },
  {
    "sql": [
      "PRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_observations` (\n\t`object_id` text NOT NULL,\n\t`revision` integer NOT NULL,\n\t`width` integer NOT NULL,\n\t`width_from` integer NOT NULL,\n\t`width_to` integer NOT NULL,\n\t`width_from_edge` text DEFAULT 'range' NOT NULL,\n\t`width_to_edge` text DEFAULT 'range' NOT NULL,\n\t`parent_key` text,\n\t`name` text,\n\t`box_x` real,\n\t`box_y` real,\n\t`box_w` real,\n\t`box_h` real,\n\t`text` text,\n\t`fingerprint` text,\n\t`appearance` text,\n\t`unit_key` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`),\n\tCONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_observations_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)\n);\n",
      "\nINSERT INTO `__new_observations`(`object_id`, `revision`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `appearance`, `unit_key`, `at`) SELECT `object_id`, `revision`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `appearance`, `unit_key`, `at` FROM `observations`;",
      "\nDROP TABLE `observations`;",
      "\nALTER TABLE `__new_observations` RENAME TO `observations`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nPRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\t`cover_id` text,\n\t`cover_level` integer,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT \"edges_cover\" CHECK((\"cover_id\" is null) = (\"cover_level\" is null)),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nINSERT INTO `__new_edges`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level` FROM `edges`;",
      "\nDROP TABLE `edges`;",
      "\nALTER TABLE `__new_edges` RENAME TO `edges`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nCREATE INDEX `observations_width` ON `observations` (`object_id`,`width_from`,`width_to`,`revision`);",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_object`,coalesce(\"right_object\", ''));",
      "\nCREATE INDEX `runs_target` ON `runs` (`target_id`);"
    ],
    "bps": true,
    "folderMillis": 1797872812000,
    "hash": "d186de9bdd06f444d2e3476570178792b6e2e8485ccbfd97cc8b3e64cb450247",
    "name": "20261221170652_derivable_columns"
  },
  {
    "sql": [
      "CREATE TABLE `shots` (\n\t`file` text NOT NULL,\n\t`node` text NOT NULL,\n\t`render` text NOT NULL,\n\t`scale` real NOT NULL,\n\t`digest` text NOT NULL,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `shots_pk` PRIMARY KEY(`file`, `node`, `render`, `scale`),\n\tCONSTRAINT `fk_shots_digest_images_digest_fk` FOREIGN KEY (`digest`) REFERENCES `images`(`digest`)\n);\n",
      "\nALTER TABLE `designs` ADD `render` text;"
    ],
    "bps": true,
    "folderMillis": 1797878740000,
    "hash": "4fd478b7c823fa2650e0b6466b6de6afdac19240831f93d85e22488265995fe7",
    "name": "20261221184540_shot_cache_by_render_key"
  },
  {
    "sql": [
      "CREATE TABLE `assets` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`digest` text NOT NULL,\n\t`role` text NOT NULL,\n\t`run` integer,\n\t`region` text,\n\t`file` text,\n\t`node` text,\n\t`render` text,\n\t`scale` real,\n\t`reclaimed` integer,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_assets_digest_images_digest_fk` FOREIGN KEY (`digest`) REFERENCES `images`(`digest`),\n\tCONSTRAINT `fk_assets_run_runs_run_id_fk` FOREIGN KEY (`run`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT \"assets_of_a_run\" CHECK((\"run\" is null) = (\"region\" is null)),\n\tCONSTRAINT \"assets_of_an_export\" CHECK((\"file\" is null) = (\"node\" is null) and (\"file\" is null) = (\"render\" is null) and (\"file\" is null) = (\"scale\" is null)),\n\tCONSTRAINT \"assets_named\" CHECK(\"run\" is not null or \"file\" is not null)\n);\n",
      "\nALTER TABLE `images` ADD `reclaimed` integer;",
      "\nCREATE UNIQUE INDEX `assets_of_run` ON `assets` (`run`,`region`,`role`);",
      "\nCREATE UNIQUE INDEX `assets_exported` ON `assets` (`file`,`node`,`render`,`scale`);",
      "\nCREATE INDEX `assets_digest` ON `assets` (`digest`);",
      "\nDROP TABLE `shots`;"
    ],
    "bps": true,
    "folderMillis": 1797880701000,
    "hash": "db5390a75b8d11d422fcecc390d5d2ee7a261e642edd4bca54841cd5e82b4d69",
    "name": "20261221191821_assets_name_their_runs"
  },
  {
    "sql": [
      "ALTER TABLE `settings` ADD `strategy_naming` text DEFAULT 'unstated' NOT NULL;",
      "\nALTER TABLE `settings` ADD `band_confidence` real DEFAULT 0 NOT NULL;",
      "\nDROP INDEX `settings_content`;",
      "\nCREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`strategy_naming`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`wrapper_open_cost`,`wrapper_extend_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_confidence`,`band_mint`,`band_retire`);\n"
    ],
    "bps": true,
    "folderMillis": 1797896848000,
    "hash": "bb8a776fb1a6af00558a8a96289ba033b19b62e9720bc22d1ce5c78edf67151c",
    "name": "20261221234728_naming_slot_and_confidence_floor"
  },
  {
    "sql": [
      "ALTER TABLE `ballots` RENAME COLUMN `won` TO `chosen`;",
      "\nALTER TABLE `edges` ADD `refused_tests` text;",
      "\nALTER TABLE `edges` ADD `refused_confidence` real;",
      "\nALTER TABLE `edges` ADD `refused_margin` real;"
    ],
    "bps": true,
    "folderMillis": 1797898953000,
    "hash": "ee32ec1448f0d922801828fc41203744d236cb08913c0ee9822d846c8d8d633e",
    "name": "20261222002233_refused_by_the_band"
  },
  {
    "sql": [
      "CREATE TABLE `readings` (\n\t`run_id` integer PRIMARY KEY,\n\t`measured` text,\n\t`unserved` text NOT NULL,\n\t`probes` integer NOT NULL,\n\t`bytes` integer NOT NULL,\n\t`reclaimed` integer,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `fk_readings_run_id_runs_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT \"readings_reclaimed\" CHECK((\"measured\" is null) = (\"reclaimed\" is not null))\n);\n",
      "\nCREATE INDEX `readings_at` ON `readings` (`at`);"
    ],
    "bps": true,
    "folderMillis": 1797930007000,
    "hash": "e1aba82eed665ff9117aa7cb87e2f61c4ee14d084200480388fc32c0e0c641fd",
    "name": "20261222090007_readings_of_a_run"
  },
  {
    "sql": [
      "CREATE TABLE `__new_objects` (\n\t`object_id` text PRIMARY KEY,\n\t`model` text NOT NULL,\n\t`key` text NOT NULL,\n\t`first_seen` integer NOT NULL,\n\t`last_seen` integer NOT NULL\n);\n",
      "\nINSERT INTO `__new_objects` (`object_id`, `model`, `key`, `first_seen`, `last_seen`) SELECT `object_id`, `model`, `key`, min(`first_seen`), max(`last_seen`) FROM `objects` GROUP BY `object_id`;\n",
      "\nCREATE TABLE `__new_observations` (\n\t`object_id` text NOT NULL,\n\t`revision` integer NOT NULL,\n\t`width` integer NOT NULL,\n\t`width_from` integer NOT NULL,\n\t`width_to` integer NOT NULL,\n\t`width_from_edge` text DEFAULT 'range' NOT NULL,\n\t`width_to_edge` text DEFAULT 'range' NOT NULL,\n\t`parent_key` text,\n\t`name` text,\n\t`box_x` real,\n\t`box_y` real,\n\t`box_w` real,\n\t`box_h` real,\n\t`text` text,\n\t`fingerprint` text,\n\t`appearance` text,\n\t`unit_key` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `observations_pk` PRIMARY KEY(`object_id`, `revision`),\n\tCONSTRAINT `fk_observations_object_id_objects_object_id_fk` FOREIGN KEY (`object_id`) REFERENCES `__new_objects`(`object_id`),\n\tCONSTRAINT `fk_observations_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)\n);\n",
      "\nINSERT INTO `__new_observations` SELECT `object_id`, `revision`, `width`, `width_from`, `width_to`, `width_from_edge`, `width_to_edge`, `parent_key`, `name`, `box_x`, `box_y`, `box_w`, `box_h`, `text`, `fingerprint`, `appearance`, `unit_key`, `at` FROM `observations`;\n",
      "\nDROP TABLE `observations`;\n",
      "\nALTER TABLE `__new_observations` RENAME TO `observations`;\n",
      "\nCREATE INDEX `observations_width` ON `observations` (`object_id`,`width_from`,`width_to`,`revision`);\n",
      "\nCREATE INDEX `observations_revision` ON `observations` (`revision`);\n",
      "\nCREATE TABLE `__new_edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\t`cover_id` text,\n\t`cover_level` integer,\n\t`refused_tests` text,\n\t`refused_confidence` real,\n\t`refused_margin` real,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `__new_objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `__new_objects`(`object_id`),\n\tCONSTRAINT \"edges_cover\" CHECK((\"cover_id\" is null) = (\"cover_level\" is null)),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"pinned\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"pinned\" is not null and \"reason\" is not null))\n);\n",
      "\nINSERT INTO `__new_edges` SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `pinned`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level`, `refused_tests`, `refused_confidence`, `refused_margin` FROM `edges`;\n",
      "\nDROP TABLE `edges`;\n",
      "\nALTER TABLE `__new_edges` RENAME TO `edges`;\n",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_object`,coalesce(\"right_object\", ''));\n",
      "\nDROP TABLE `objects`;\n",
      "\nALTER TABLE `__new_objects` RENAME TO `objects`;\n",
      "\nCREATE INDEX `objects_model` ON `objects` (`model`,`key`);\n",
      "\nCREATE UNIQUE INDEX `designs_version` ON `designs` (`file`,`node`,coalesce(\"version\", ''));\n",
      "\nCREATE INDEX `designs_render` ON `designs` (`file`,`render`);\n"
    ],
    "bps": true,
    "folderMillis": 1797932429000,
    "hash": "5b5cd90a93ba8578951e4ceb077af917e80e614dd1a28dd3aa7919172c0b8766",
    "name": "20261222094029_objects_are_the_identity_spine"
  },
  {
    "sql": [
      "CREATE TABLE `checkouts` (\n\t`checkout_id` text PRIMARY KEY,\n\t`path` text NOT NULL,\n\t`repo` text,\n\t`parent` text,\n\t`created` integer NOT NULL,\n\t`last_seen` integer NOT NULL,\n\t`state` text NOT NULL\n);\n",
      "\nCREATE UNIQUE INDEX `checkouts_path` ON `checkouts` (`path`);",
      "\nCREATE INDEX `checkouts_state` ON `checkouts` (`state`,`last_seen`);",
      "\nINSERT INTO `checkouts` (`checkout_id`, `path`, `repo`, `parent`, `created`, `last_seen`, `state`)\nSELECT lower(hex(randomblob(16))), `targets`.`project`, NULL, NULL,\n\tcoalesce(min(`runs`.`at`), cast(strftime('%s', 'now') as integer) * 1000),\n\tcoalesce(max(`runs`.`at`), cast(strftime('%s', 'now') as integer) * 1000),\n\t'live'\nFROM `targets` LEFT JOIN `runs` ON `runs`.`target_id` = `targets`.`target_id`\nGROUP BY `targets`.`project`;",
      "\nALTER TABLE `runs` ADD `checkout` text;",
      "\nALTER TABLE `runs` ADD `branch` text;",
      "\nALTER TABLE `runs` ADD `head` text;",
      "\nALTER TABLE `runs` ADD `dirty` integer;",
      "\nALTER TABLE `runs` ADD `tree_unread` text;",
      "\nALTER TABLE `runs` ADD `ballots_reclaimed` integer;",
      "\nALTER TABLE `runs` ADD `observations_reclaimed` integer;",
      "\nUPDATE `runs` SET `checkout` = (\n\tSELECT `checkouts`.`checkout_id` FROM `targets`\n\tJOIN `checkouts` ON `checkouts`.`path` = `targets`.`project`\n\tWHERE `targets`.`target_id` = `runs`.`target_id`\n);",
      "\nCREATE INDEX `runs_checkout` ON `runs` (`checkout`,`at`);",
      "\nCREATE TABLE `__new_designs` (\n\t`file` text NOT NULL,\n\t`node` text NOT NULL,\n\t`version` text,\n\t`render` text,\n\t`document` text,\n\t`reclaimed` integer,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `designs_pk` PRIMARY KEY(`file`, `node`, `version`),\n\tCONSTRAINT \"designs_reclaimed\" CHECK((\"document\" is null) = (\"reclaimed\" is not null))\n);\n",
      "\nINSERT INTO `__new_designs`(`file`, `node`, `version`, `render`, `document`, `reclaimed`, `at`) SELECT `file`, `node`, `version`, `render`, `document`, NULL, `at` FROM `designs`;",
      "\nDROP TABLE `designs`;",
      "\nALTER TABLE `__new_designs` RENAME TO `designs`;",
      "\nCREATE UNIQUE INDEX `designs_version` ON `designs` (`file`,`node`,coalesce(\"version\", ''));",
      "\nCREATE INDEX `designs_render` ON `designs` (`file`,`render`);",
      "\nCREATE INDEX `designs_at` ON `designs` (`at`);\n"
    ],
    "bps": true,
    "folderMillis": 1797935192000,
    "hash": "306bf756d5f2f5739a37920f333e5464b8b6f38ef5edd86577b765db627f96a8",
    "name": "20261222102632_the_store_keeps_what_a_month_needs"
  },
  {
    "sql": [
      "ALTER TABLE `settings` ADD `bound_notation_delta_e2000` real DEFAULT 0 NOT NULL;",
      "\nDROP INDEX `settings_content`;",
      "\nCREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`strategy_naming`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`bound_notation_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`wrapper_open_cost`,`wrapper_extend_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_confidence`,`band_mint`,`band_retire`);"
    ],
    "bps": true,
    "folderMillis": 1797938801000,
    "hash": "ac04ff5fa0b784492d8a2bc50fc2d3f41a437d155a5ff4d8940771da465c065a",
    "name": "20261222112641_a_bound_colour_has_its_own_floor"
  },
  {
    "sql": [
      "ALTER TABLE `settings` ADD `band_scored` real DEFAULT 0 NOT NULL;",
      "\nDROP INDEX `settings_content`;",
      "\nCREATE UNIQUE INDEX `settings_content` ON `settings` (`strategy_nearness`,`strategy_assignment`,`strategy_text`,`strategy_structure`,`strategy_naming`,`channel_order`,`alignment_px`,`placement_percent_of_separation`,`length_px`,`angle_degrees`,`area_overlap_percent`,`flat_area_delta_e2000`,`provisional_text_and_edge_delta_e2000`,`bound_notation_delta_e2000`,`grouping_wins_by_ratio`,`outranked_by`,`pairing_nearest_ratio`,`missing_cost`,`extra_cost`,`wrapper_open_cost`,`wrapper_extend_cost`,`report_when_expected_by_chance_below`,`band_incumbent`,`band_margin`,`band_confidence`,`band_scored`,`band_mint`,`band_retire`);\n"
    ],
    "bps": true,
    "folderMillis": 1797940379000,
    "hash": "843faaab7427192744ad26efea707fc9b23d83a165ce18d7fa3b6ea0a4be4ba8",
    "name": "20261222115259_a_reading_needs_a_confident_pair"
  },
  {
    "sql": [
      "ALTER TABLE `assets` ADD `pictured_node` text;",
      "\nDROP INDEX IF EXISTS `assets_of_run`;",
      "\nCREATE UNIQUE INDEX `assets_of_region` ON `assets` (`run`,`region`,`role`) WHERE \"assets\".\"pictured_node\" is null;",
      "\nCREATE UNIQUE INDEX `assets_of_node` ON `assets` (`run`,`region`,`role`,`pictured_node`) WHERE \"assets\".\"pictured_node\" is not null;"
    ],
    "bps": true,
    "folderMillis": 1797964311000,
    "hash": "5f4067c32e2f7734da0d43dc2c88706f8ffa47111337788f09cecd728d87e5f2",
    "name": "20261222183151_a_finding_carries_its_picture"
  },
  {
    "sql": [
      "ALTER TABLE `runs` ADD `code_version` text;",
      "\nALTER TABLE `runs` ADD `code_commit` text;",
      "\nALTER TABLE `runs` ADD `code_dirty` integer;",
      "\nALTER TABLE `runs` ADD `code_unread` text;"
    ],
    "bps": true,
    "folderMillis": 1798107958000,
    "hash": "75160bf7cc4d0eae6a5a56f9c0c1f82684018d875361b535107cd9f13e7c3bdb",
    "name": "20261224102558_a_run_names_the_code_that_settled_it"
  },
  {
    "sql": [
      "CREATE TABLE `findings` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`region` text NOT NULL,\n\t`statement` text NOT NULL,\n\t`cause` text NOT NULL,\n\t`kind` text NOT NULL,\n\t`states` text NOT NULL,\n\t`hint` text NOT NULL,\n\t`stated_key` text NOT NULL,\n\t`design_key` text NOT NULL,\n\t`page_key` text,\n\t`width_from` integer NOT NULL,\n\t`width_to` integer NOT NULL,\n\t`width_from_edge` text NOT NULL,\n\t`width_to_edge` text NOT NULL,\n\t`widths` text NOT NULL,\n\t`answered` text NOT NULL,\n\t`verdict` text,\n\t`because` text,\n\t`stands` text,\n\t`observed` text,\n\t`displaced` text,\n\t`pairing` text NOT NULL,\n\t`page_confidence` real,\n\t`page_margin` real,\n\t`saw` text NOT NULL,\n\t`placed` text NOT NULL,\n\t`source_file` text,\n\t`source_line` integer,\n\t`source_column` integer,\n\t`component` text,\n\t`pictured` text NOT NULL,\n\t`page_digest` text,\n\t`design_digest` text,\n\t`difference_digest` text,\n\tCONSTRAINT `fk_findings_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_findings_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT \"findings_answer\" CHECK((\"answered\" = 'scored' and \"verdict\" is not null and \"stands\" is not null and \"because\" is null) or (\"answered\" = 'absent' and \"verdict\" is null and \"stands\" is null and \"because\" is not null)),\n\tCONSTRAINT \"findings_pair\" CHECK((\"page_confidence\" is null) = (\"page_margin\" is null)),\n\tCONSTRAINT \"findings_place\" CHECK((\"source_file\" is null) = (\"source_line\" is null) and (\"source_file\" is null) = (\"source_column\" is null) and (\"placed\" = 'source') = (\"source_file\" is not null)),\n\tCONSTRAINT \"findings_crops\" CHECK((\"pictured\" = 'crops' and \"page_digest\" is not null and \"design_digest\" is not null and \"difference_digest\" is not null) or (\"pictured\" = 'sides' and \"page_digest\" is not null and \"design_digest\" is not null and \"difference_digest\" is null) or (\"pictured\" = 'unread' and \"page_digest\" is null and \"design_digest\" is null and \"difference_digest\" is null))\n);\n",
      "\nCREATE TABLE `unexplained` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`region` text NOT NULL,\n\t`says` text NOT NULL,\n\t`why` text NOT NULL,\n\t`design_key` text,\n\t`page_key` text,\n\t`box_x` real NOT NULL,\n\t`box_y` real NOT NULL,\n\t`box_w` real NOT NULL,\n\t`box_h` real NOT NULL,\n\t`pixels` integer NOT NULL,\n\t`differing` integer NOT NULL,\n\t`expected_by_chance` real NOT NULL,\n\t`placed` text NOT NULL,\n\t`source_file` text,\n\t`source_line` integer,\n\t`source_column` integer,\n\t`component` text,\n\t`pictured` text NOT NULL,\n\t`page_digest` text,\n\t`design_digest` text,\n\t`difference_digest` text,\n\tCONSTRAINT `fk_unexplained_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_unexplained_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT \"unexplained_place\" CHECK((\"source_file\" is null) = (\"source_line\" is null) and (\"source_file\" is null) = (\"source_column\" is null) and (\"placed\" = 'source') = (\"source_file\" is not null)),\n\tCONSTRAINT \"unexplained_crops\" CHECK((\"pictured\" = 'crops' and \"page_digest\" is not null and \"design_digest\" is not null and \"difference_digest\" is not null) or (\"pictured\" = 'sides' and \"page_digest\" is not null and \"design_digest\" is not null and \"difference_digest\" is null) or (\"pictured\" = 'unread' and \"page_digest\" is null and \"design_digest\" is null and \"difference_digest\" is null))\n);\n",
      "\nCREATE UNIQUE INDEX `findings_reading` ON `findings` (`target_id`,`revision`,`region`,`statement`,`width_from`,`cause`,coalesce(\"page_key\", ''));",
      "\nCREATE INDEX `findings_statement` ON `findings` (`target_id`,`statement`,`revision`);",
      "\nCREATE INDEX `findings_cause` ON `findings` (`target_id`,`cause`,`revision`);",
      "\nCREATE INDEX `findings_revision` ON `findings` (`revision`);",
      "\nCREATE UNIQUE INDEX `unexplained_region` ON `unexplained` (`target_id`,`revision`,`region`,coalesce(\"design_key\", ''),coalesce(\"page_key\", ''),`box_x`,`box_y`,`box_w`,`box_h`);",
      "\nCREATE INDEX `unexplained_revision` ON `unexplained` (`revision`);"
    ],
    "bps": true,
    "folderMillis": 1798140193000,
    "hash": "38067eaed01a2920bf3c1cc3e5ae994cbc0fa7a3af923438e43c4ebc163314e2",
    "name": "20261224192313_the_store_keeps_what_the_tool_concluded"
  },
  {
    "sql": [
      "CREATE TABLE `culled` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`promise` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`rank` integer NOT NULL,\n\t`cutoff` real NOT NULL,\n\t`kept` integer NOT NULL,\n\t`considered` integer NOT NULL,\n\t`dropped` integer NOT NULL,\n\tCONSTRAINT `fk_culled_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_culled_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`)\n);\n",
      "\nCREATE UNIQUE INDEX `culled_pair` ON `culled` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);",
      "\nCREATE INDEX `culled_revision` ON `culled` (`revision`);"
    ],
    "bps": true,
    "folderMillis": 1798245274000,
    "hash": "a18a8e7d214d25e87e471217ef9da700fe4c815e16cb469dfe53da591e385eab",
    "name": "20261226003434_the_nearness_stage_says_what_it_dropped"
  },
  {
    "sql": [
      "ALTER TABLE `designs` ADD `designSource` text;",
      "\nALTER TABLE `designs` ADD `reader_format` integer;"
    ],
    "bps": true,
    "folderMillis": 1798372266000,
    "hash": "0f730c9e623aa4a07bb510cfa67499cfed9376876e0dc813e0acb537f642ec1b",
    "name": "20261227115106_document_reader"
  },
  {
    "sql": [
      "ALTER TABLE `assets` ADD `producer` text;"
    ],
    "bps": true,
    "folderMillis": 1798372438000,
    "hash": "b8def5444fad902851e9911ec7eb1c53a6d6800eafe6106fc24e2775271bb297",
    "name": "20261227115358_asset_producer"
  },
  {
    "sql": [
      "PRAGMA foreign_keys=OFF;",
      "\nCREATE TABLE `__new_edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_object` text NOT NULL,\n\t`right_object` text,\n\t`state` text NOT NULL,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`relation` text,\n\t`confidence` real,\n\t`margin` real,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\t`cover_id` text,\n\t`cover_level` integer,\n\t`refused_tests` text,\n\t`refused_confidence` real,\n\t`refused_margin` real,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`),\n\tCONSTRAINT `fk_edges_revision_runs_run_id_fk` FOREIGN KEY (`revision`) REFERENCES `runs`(`run_id`),\n\tCONSTRAINT `fk_edges_left_object_objects_object_id_fk` FOREIGN KEY (`left_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT `fk_edges_right_object_objects_object_id_fk` FOREIGN KEY (`right_object`) REFERENCES `objects`(`object_id`),\n\tCONSTRAINT \"edges_cover\" CHECK((\"cover_id\" is null) = (\"cover_level\" is null)),\n\tCONSTRAINT \"edges_shape\" CHECK((\"state\" = 'orphan' and \"right_object\" is null and \"relation\" is null and \"confidence\" is null and \"margin\" is null and \"reason\" is null) or (\"state\" <> 'orphan' and \"right_object\" is not null and \"relation\" is not null and \"confidence\" is not null and \"margin\" is not null and \"reason\" is not null))\n);\n",
      "\nINSERT INTO `__new_edges`(`seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level`, `refused_tests`, `refused_confidence`, `refused_margin`) SELECT `seq`, `target_id`, `revision`, `at`, `kind`, `left_object`, `right_object`, `state`, `runs`, `missing`, `relation`, `confidence`, `margin`, `reason`, `reason_detail`, `moved_from`, `moved_why`, `cover_id`, `cover_level`, `refused_tests`, `refused_confidence`, `refused_margin` FROM `edges`;",
      "\nDROP TABLE `edges`;",
      "\nALTER TABLE `__new_edges` RENAME TO `edges`;",
      "\nPRAGMA foreign_keys=ON;",
      "\nCREATE UNIQUE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_object`,coalesce(\"right_object\", ''));",
      "\nALTER TABLE `runs` DROP COLUMN `scored_pins`;"
    ],
    "bps": true,
    "folderMillis": 1798446890000,
    "hash": "8a492eb747f6df4364dbbbe69568d43decd41f41224fee77553a49595517b739",
    "name": "20261228083450_the_dead_seams_go"
  },
  {
    "sql": [
      "ALTER TABLE `unexplained` ADD `registered` text;"
    ],
    "bps": true,
    "folderMillis": 1798486158000,
    "hash": "cce59bf57f589c2dcf3827495027a92bb9f77faf82de868e1aaee2df768ba5f2",
    "name": "20261228192918_a_region_states_its_registration"
  },
  {
    "sql": [
      "ALTER TABLE `images` ADD `format` text DEFAULT 'png' NOT NULL;",
      "\nDROP INDEX IF EXISTS `assets_exported`;",
      "\nCREATE UNIQUE INDEX `assets_exported` ON `assets` (`file`,`node`,`render`,`scale`,`role`);"
    ],
    "bps": true,
    "folderMillis": 1798496400000,
    "hash": "64fbda65ccff9be24dc3d887a982ba559f72e5c6e76ad18a468082c7c50e2af2",
    "name": "20261228222000_a_drawing_is_kept_as_bytes"
  },
  {
    "sql": [
      "ALTER TABLE `edges` ADD `refused_why` text;"
    ],
    "bps": true,
    "folderMillis": 1798505473000,
    "hash": "0f2722a9c9ca1b9003e5fb7b48194b12cbeeaa3db02a9704e89670afa0685cdb",
    "name": "20261229005113_an_orphan_says_why_it_was_refused"
  },
  {
    "sql": [
      "UPDATE edges AS orphan\nSET refused_why = 'contested'\nWHERE orphan.state = 'orphan' AND orphan.refused_why = 'unjoined'\n  AND EXISTS (\n    SELECT 1\n    FROM objects AS node\n    JOIN ballots AS tried ON tried.left_key = node.key\n    JOIN ballots AS winner ON winner.target_id = tried.target_id\n      AND winner.revision = tried.revision AND winner.kind = tried.kind\n      AND winner.candidate_key = tried.candidate_key AND winner.left_key <> tried.left_key\n      AND winner.chosen = 1\n    WHERE node.object_id = orphan.left_object\n      AND tried.target_id = orphan.target_id AND tried.revision = orphan.revision AND tried.kind = orphan.kind\n      AND tried.score = (\n        SELECT max(score) FROM ballots\n        WHERE target_id = tried.target_id AND revision = tried.revision\n          AND kind = tried.kind AND left_key = tried.left_key\n      )\n  );\n"
    ],
    "bps": true,
    "folderMillis": 1798511115000,
    "hash": "4150f2b8640aa04f4c70201af1fdc1ae757f7480725a48a5ee456253c2d353c1",
    "name": "20261229022515_an_orphan_lost_a_contested_candidate"
  },
  {
    "sql": [
      "UPDATE edges AS orphan\nSET refused_why = 'priced-out'\nWHERE orphan.state = 'orphan' AND orphan.refused_why = 'unjoined' AND orphan.kind = 'fom-dom'\n  AND EXISTS (\n    SELECT 1\n    FROM runs\n    JOIN settings USING (settings_id)\n    JOIN objects AS node ON node.object_id = orphan.left_object\n    JOIN ballots AS best ON best.target_id = orphan.target_id AND best.revision = orphan.revision\n      AND best.kind = orphan.kind AND best.left_key = node.key\n    WHERE runs.run_id = orphan.revision AND runs.ballots_reclaimed IS NULL\n      AND settings.strategy_structure = 'flat-assignment'\n      AND settings.strategy_assignment IN ('jonker-volgenant', 'jonker-volgenant>minimum-weight-edge-cover')\n      AND best.chosen = 0\n      AND NOT EXISTS (\n        SELECT 1 FROM ballots AS other\n        WHERE other.target_id = best.target_id AND other.revision = best.revision AND other.kind = best.kind\n          AND other.seq <> best.seq\n          AND ((other.left_key = best.left_key AND other.score >= best.score)\n            OR other.candidate_key = best.candidate_key)\n      )\n      AND NOT EXISTS (\n        SELECT 1 FROM edges AS held\n        JOIN objects AS partner ON partner.object_id = held.right_object\n        WHERE held.target_id = best.target_id AND held.revision = best.revision AND held.kind = best.kind\n          AND held.state IN ('matched', 'tentative') AND partner.key = best.candidate_key\n      )\n  );\n"
    ],
    "bps": true,
    "folderMillis": 1798547819000,
    "hash": "4f8003365b1b5b1a2ccf0c971b25ef9a5eefe32005b093b7173bae44894743eb",
    "name": "20261229123659_a_free_candidate_did_not_clear_the_assignment_price"
  }
]
