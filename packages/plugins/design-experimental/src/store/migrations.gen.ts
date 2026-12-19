import type {MigrationMeta} from 'drizzle-orm/migrator'

export const migrations: MigrationMeta[] = [
  {
    "sql": [
      "CREATE TABLE `ballots` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`score` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`won` integer NOT NULL,\n\tCONSTRAINT `fk_ballots_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE TABLE `edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target_id` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`left_key` text NOT NULL,\n\t`right_key` text,\n\t`state` text,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`listed` integer NOT NULL,\n\t`cardinality` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`reason_detail` text,\n\t`moved_from` text,\n\t`moved_why` text,\n\tCONSTRAINT `fk_edges_target_id_targets_target_id_fk` FOREIGN KEY (`target_id`) REFERENCES `targets`(`target_id`)\n);\n",
      "\nCREATE TABLE `openings` (\n\t`project` text NOT NULL,\n\t`file` text NOT NULL,\n\t`keys` text NOT NULL,\n\t`tree` text,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `openings_pk` PRIMARY KEY(`project`, `file`)\n);\n",
      "\nCREATE TABLE `targets` (\n\t`target_id` integer PRIMARY KEY AUTOINCREMENT,\n\t`project` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL\n);\n",
      "\nCREATE INDEX `ballots_pair` ON `ballots` (`target_id`,`revision`,`kind`,`left_key`,`candidate_key`);",
      "\nCREATE INDEX `edges_pair` ON `edges` (`target_id`,`revision`,`kind`,`left_key`,`right_key`);",
      "\nCREATE UNIQUE INDEX `targets_ref` ON `targets` (`project`,`route`,`design_file`,`design_node`);"
    ],
    "bps": true,
    "folderMillis": 1797687144000,
    "hash": "a771c751bd236098df99c5f2a1cd97c4bf5c91eedfa7c939db539e15cd71b07a",
    "name": "20261219133224_init"
  }
]
