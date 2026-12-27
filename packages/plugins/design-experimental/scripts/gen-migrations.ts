import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {readMigrationFiles} from 'drizzle-orm/migrator'

const inPackage = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const meta = readMigrationFiles({migrationsFolder: inPackage('../drizzle')})
writeFileSync(
  inPackage('../src/store/migrations.gen.ts'),
  [
    "import type {MigrationMeta} from 'drizzle-orm/migrator'",
    '',
    `export const migrations: MigrationMeta[] = ${JSON.stringify(meta, null, 2)}`,
    '',
  ].join('\n'),
)
