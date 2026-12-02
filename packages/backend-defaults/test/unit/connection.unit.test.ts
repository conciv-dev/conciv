import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {concivStateDir} from '@conciv/types/state-types'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {it} from '@effect/vitest'
import {Effect} from 'effect'
import {describe, expect} from 'vitest'
import {openDb} from '../../src/db/connection.js'

describe('openDb', () => {
  it.live(
    'opens an older database: one that applied the draft items migration under its old folder name and holds log events from before the plugin, kind and trace id columns',
    () =>
      Effect.gen(function* () {
        const stateRoot = tempDir('conciv-db-moved-migration-')
        const file = join(concivStateDir(stateRoot), 'conciv.db')
        yield* Effect.scoped(openDb(stateRoot))
        const renaming = new DatabaseSync(file)
        renaming
          .prepare('UPDATE __drizzle_migrations SET name = ? WHERE name = ?')
          .run('20261115164723_draft_items', '20261119142244_draft_items')
        for (const column of ['plugin', 'kind', 'trace_id']) {
          renaming.exec(`DROP INDEX log_events_${column}_idx`)
          renaming.exec(`ALTER TABLE log_events DROP COLUMN ${column}`)
        }
        renaming.prepare('DELETE FROM __drizzle_migrations WHERE name = ?').run('20261202111203_log_events_generated')
        renaming
          .prepare(
            'INSERT INTO log_events (id, timestamp, level, service, environment, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .run(
            'stored-before',
            '2026-12-02T10:00:00.000Z',
            'info',
            'conciv-engine',
            'test',
            JSON.stringify({plugin: 'tanstack', kind: 'request', traceId: 'trace-1'}),
            '2026-12-02T10:00:00.000Z',
          )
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
        const logColumns = opened.prepare('SELECT plugin, kind, trace_id FROM log_events WHERE kind = ?').all('request')
        opened.close()
        expect(draftColumns).toContain('items')
        expect(draftItemsRows).toHaveLength(1)
        expect(logColumns).toEqual([{plugin: 'tanstack', kind: 'request', trace_id: 'trace-1'}])
      }),
  )
})
