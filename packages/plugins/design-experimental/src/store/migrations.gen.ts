import type {MigrationMeta} from 'drizzle-orm/migrator'

export const migrations: MigrationMeta[] = [
  {
    "sql": [
      "CREATE TABLE `ballots` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`node_model` text NOT NULL,\n\t`node_key` text NOT NULL,\n\t`candidate_model` text NOT NULL,\n\t`candidate_key` text NOT NULL,\n\t`total` real NOT NULL,\n\t`terms` text NOT NULL,\n\t`won` integer NOT NULL,\n\tCONSTRAINT `fk_ballots_target_targets_id_fk` FOREIGN KEY (`target`) REFERENCES `targets`(`id`)\n);\n",
      "\nCREATE TABLE `edges` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`target` integer NOT NULL,\n\t`revision` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`node_model` text NOT NULL,\n\t`node_key` text NOT NULL,\n\t`state` text,\n\t`runs` integer NOT NULL,\n\t`missing` integer NOT NULL,\n\t`listed` integer NOT NULL,\n\t`kind` text,\n\t`right_model` text,\n\t`right_key` text,\n\t`cardinality` text,\n\t`confidence` real,\n\t`margin` real,\n\t`pinned` integer,\n\t`reason` text,\n\t`moved` text,\n\tCONSTRAINT `fk_edges_target_targets_id_fk` FOREIGN KEY (`target`) REFERENCES `targets`(`id`)\n);\n",
      "\nCREATE TABLE `openings` (\n\t`file` text PRIMARY KEY,\n\t`keys` text NOT NULL,\n\t`at` integer NOT NULL\n);\n",
      "\nCREATE TABLE `targets` (\n\t`id` integer PRIMARY KEY AUTOINCREMENT,\n\t`project` text NOT NULL,\n\t`route` text NOT NULL,\n\t`design_file` text NOT NULL,\n\t`design_node` text NOT NULL\n);\n",
      "\nCREATE INDEX `ballots_revision` ON `ballots` (`target`,`revision`,`node_key`);",
      "\nCREATE INDEX `edges_revision` ON `edges` (`target`,`revision`);",
      "\nCREATE UNIQUE INDEX `targets_ref` ON `targets` (`project`,`route`,`design_file`,`design_node`);"
    ],
    "bps": true,
    "folderMillis": 1797686082000,
    "hash": "d16cc8852946fd563f9d39e1ca4017d277310fd8f3bb18a3a0aea78822bf9cb6",
    "name": "20261219131442_init"
  }
]
