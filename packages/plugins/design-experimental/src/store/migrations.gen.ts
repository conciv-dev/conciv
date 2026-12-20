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
  }
]
