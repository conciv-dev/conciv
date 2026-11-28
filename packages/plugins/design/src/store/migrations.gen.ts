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
  }
]
