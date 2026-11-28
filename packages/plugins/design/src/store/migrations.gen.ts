import type {MigrationMeta} from 'drizzle-orm/migrator'

export const migrations: MigrationMeta[] = [
  {
    "sql": [
      "CREATE TABLE `check_log` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`source` text NOT NULL,\n\t`session` text NOT NULL,\n\t`frames` text NOT NULL,\n\t`round` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`fields` text NOT NULL\n);\n",
      "\nCREATE INDEX `check_log_source` ON `check_log` (`source`,`session`);"
    ],
    "bps": true,
    "folderMillis": 1795892549000,
    "hash": "a03f638ad7a5d59c2b72e9931a7c123ec93f97a5872042141f82055841527fcf",
    "name": "20261128190229_check_log"
  },
  {
    "sql": [
      "CREATE TABLE `component_flags` (\n\t`project` text NOT NULL,\n\t`component_id` text NOT NULL,\n\t`flag` text NOT NULL,\n\t`at` integer NOT NULL,\n\tCONSTRAINT `component_flags_pk` PRIMARY KEY(`project`, `component_id`)\n);\n",
      "\nCREATE TABLE `component_scans` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`project` text NOT NULL,\n\t`tree` text NOT NULL,\n\t`fingerprint` text NOT NULL,\n\t`modules` integer NOT NULL,\n\t`components` integer NOT NULL,\n\t`at` integer NOT NULL\n);\n",
      "\nCREATE TABLE `component_sites` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`project` text NOT NULL,\n\t`tree` text NOT NULL,\n\t`component_id` text NOT NULL,\n\t`file` text NOT NULL,\n\t`line` integer NOT NULL\n);\n",
      "\nCREATE TABLE `components` (\n\t`project` text NOT NULL,\n\t`tree` text NOT NULL,\n\t`id` text NOT NULL,\n\t`names` text NOT NULL,\n\t`file` text NOT NULL,\n\t`pkg` text,\n\t`version` text,\n\t`specifier` text NOT NULL,\n\t`renders` integer NOT NULL,\n\t`framework` text,\n\t`sentence` text,\n\t`props` text NOT NULL,\n\t`usage` text,\n\t`story` text,\n\t`line_start` integer NOT NULL,\n\t`line_end` integer NOT NULL,\n\t`imports` integer NOT NULL,\n\t`preview_error` text,\n\t`scanned_at` integer NOT NULL,\n\tCONSTRAINT `components_pk` PRIMARY KEY(`project`, `tree`, `id`)\n);\n",
      "\nCREATE INDEX `component_scans_tree` ON `component_scans` (`project`,`tree`);",
      "\nCREATE INDEX `component_sites_component` ON `component_sites` (`project`,`tree`,`component_id`);"
    ],
    "bps": true,
    "folderMillis": 1795893891000,
    "hash": "cd726a1a9d9d140afe6401b56125229296ec0c15bc34c7e82918c97e3dea984d",
    "name": "20261128192451_catalog"
  },
  {
    "sql": [
      "ALTER TABLE `check_log` ADD `image_mismatch` text;"
    ],
    "bps": true,
    "folderMillis": 1795894546000,
    "hash": "fb1f8ae38271ad83518742e362b2c2f99b51f6dd28b6a9eadc45b9bc8d67d706",
    "name": "20261128193546_image_mismatch"
  }
]
