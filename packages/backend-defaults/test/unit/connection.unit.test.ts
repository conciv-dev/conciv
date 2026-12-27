import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {concivStateDir} from '@conciv/home/state-dir'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {it} from '@effect/vitest'
import {Effect} from 'effect'
import {describe, expect} from 'vitest'
import {openDb} from '../../src/db/connection.js'
import {migrations} from '../../src/db/migrations.gen.js'

describe('openDb', () => {
  it.live('opens a database that applied the draft items migration under its old folder name', () =>
    Effect.gen(function* () {
      const stateRoot = tempDir('conciv-db-moved-migration-')
      const file = join(concivStateDir(stateRoot), 'conciv.db')
      yield* Effect.scoped(openDb(stateRoot))
      const renaming = new DatabaseSync(file)
      renaming
        .prepare('UPDATE __drizzle_migrations SET name = ? WHERE name = ?')
        .run('20261115164723_draft_items', '20261119142244_draft_items')
      renaming.close()

      yield* Effect.scoped(openDb(stateRoot))

      const opened = new DatabaseSync(file)
      const draftColumns = opened
        .prepare('SELECT name FROM pragma_table_info(?)')
        .all('drafts')
        .map((row) => String(row.name))
      const draftItemsRows = opened
        .prepare('SELECT name FROM __drizzle_migrations WHERE name LIKE ?')
        .all('%_draft_items')
      opened.close()
      expect(draftColumns).toContain('items')
      expect(draftItemsRows).toHaveLength(1)
    }),
  )
})

describe('the session harnesses migration', () => {
  it.live(
    'carries the thread a session is on and every thread a switch left behind, and drops the namespace that held them',
    () =>
      Effect.gen(function* () {
        const SESSION_HARNESSES = '20261222103643_session_harnesses'

        function seedBefore(file: string, seed: readonly string[]): void {
          const seeded = new DatabaseSync(file)
          seeded.exec(
            'CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash text NOT NULL, created_at numeric, name text, applied_at TEXT)',
          )
          for (const migration of migrations.slice(
            0,
            migrations.findIndex((meta) => meta.name === SESSION_HARNESSES),
          )) {
            for (const statement of migration.sql) seeded.exec(statement)
            seeded
              .prepare('INSERT INTO __drizzle_migrations (hash, created_at, name) VALUES (?, ?, ?)')
              .run(migration.hash, migration.folderMillis, migration.name ?? '')
          }
          for (const statement of seed) seeded.exec(statement)
          seeded.close()
        }
        const stateRoot = tempDir('conciv-db-session-harnesses-')
        const stateDir = concivStateDir(stateRoot)
        const file = join(stateDir, 'conciv.db')
        mkdirSync(stateDir, {recursive: true})
        seedBefore(file, [
          `INSERT INTO sessions (id, harness_kind, harness_session_id, origin, cwd, created_at, updated_at)
         VALUES ('ses_current', 'claude', 'thread-current', 'chat', '/work', 10, 11),
                ('ses_switched', 'codex', 'thread-now', 'chat', '/work', 20, 90)`,
          `INSERT INTO chat_metadata (namespace, key, value_json)
         VALUES ('conciv.session.earlierNatives', 'ses_switched',
                 '[{"harnessKind":"claude","nativeId":"thread-old"},{"harnessKind":"codex","nativeId":"thread-now"}]')`,
        ])

        yield* Effect.scoped(openDb(stateRoot))

        const opened = new DatabaseSync(file)
        const carried = opened
          .prepare(
            'SELECT session_id, harness_kind, harness_session_id, cwd, created_at, ended_at FROM session_harnesses ORDER BY harness_session_id',
          )
          .all()
        const namespaces = opened
          .prepare('SELECT count(*) AS held FROM chat_metadata WHERE namespace = ?')
          .all('conciv.session.earlierNatives')
        const columns = opened
          .prepare('SELECT name FROM pragma_table_info(?)')
          .all('sessions')
          .map((row) => String(row.name))
        opened.close()

        expect(carried).toEqual([
          {
            session_id: 'ses_current',
            harness_kind: 'claude',
            harness_session_id: 'thread-current',
            cwd: '/work',
            created_at: 10,
            ended_at: null,
          },
          {
            session_id: 'ses_switched',
            harness_kind: 'codex',
            harness_session_id: 'thread-now',
            cwd: '/work',
            created_at: 20,
            ended_at: null,
          },
          {
            session_id: 'ses_switched',
            harness_kind: 'claude',
            harness_session_id: 'thread-old',
            cwd: '/work',
            created_at: 20,
            ended_at: 90,
          },
        ])
        expect(namespaces).toEqual([{held: 0}])
        expect(columns).not.toContain('harness_session_id')
      }),
  )
})
