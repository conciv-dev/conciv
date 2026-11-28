import type {MigrationMeta} from 'drizzle-orm/migrator'

export const storeMigrations: MigrationMeta[] = [
  {
    sql: [
      'CREATE TABLE `check_log` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT,\n\t`source` text NOT NULL,\n\t`session` text NOT NULL,\n\t`frames` text NOT NULL,\n\t`round` integer NOT NULL,\n\t`at` integer NOT NULL,\n\t`fields` text NOT NULL\n);\n',
      '\nCREATE INDEX `check_log_source` ON `check_log` (`source`,`session`);\n',
    ],
    bps: true,
    folderMillis: 1795910400000,
    hash: '9f7f5cd84c9b1c2d48cb3ea39cccb12da8a3ddd48db62f457322183040550a05',
    name: '20261128000000_check_log',
  },
]
