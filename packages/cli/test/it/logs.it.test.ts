import {stripVTControlCharacters} from 'node:util'
import stringWidth from 'string-width'
import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {makeRpcClient} from '@conciv/client'
import {renderFields, renderQuery} from '../../src/logs-view.js'
import {cli, cliInTerminal} from '../utils/cli.js'

describe('reading the stored logs from the terminal', () => {
  it("conciv logs query passes its predicate, --grep, --since, --sort, --limit and --cursor to the engine, counts with --group-by and --bucket, lists a field's top values with fields --key, points at a bad predicate, prints JSON off a terminal and a table on one, and a predicate cannot be followed, and logs level and logs redact save the setting for all projects and print the effective value with where it comes from", async ({
    createEngine,
  }) => {
    const plain = (text: string) => stripVTControlCharacters(text).trimEnd().split('\n')
    const service = 'cli-logs-journey'
    const engine = await createEngine({logLevel: 'info'})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const minute = Math.floor(Date.now() / 60_000) * 60_000 - 60_000
    const since = new Date(minute).toISOString()
    const later = new Date(minute + 1_000).toISOString()
    const earlier = new Date(minute - 3_600_000).toISOString()
    await rpc.logs.write({
      events: [
        {level: 'info', timestamp: earlier, service, fields: {message: 'slow call before', durationMs: 5000}},
        {level: 'error', timestamp: since, service, fields: {message: 'haystack broke'}},
        {level: 'info', timestamp: since, service, fields: {message: 'slow page call', durationMs: 1200}},
        {
          level: 'warn',
          timestamp: since,
          service,
          fields: {message: 'slow server call', plugin: 'tanstack', durationMs: 900},
        },
        {
          level: 'warn',
          timestamp: later,
          service,
          fields: {message: 'quick server call', plugin: 'tanstack', durationMs: 20},
        },
      ],
    })

    const ours = `service == "${service}"`
    const paging = [
      'logs',
      'query',
      ours,
      '--grep',
      'call',
      '--since',
      since,
      '--sort',
      'durationMs:desc',
      '--limit',
      '2',
    ]
    const first = await cli(paging, {engine})
    expect(first.exitCode).toBe(0)
    const firstPage = JSON.parse(first.stdout)
    expect(firstPage).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [
          expect.objectContaining({level: 'info', service, message: 'slow page call'}),
          expect.objectContaining({level: 'warn', service, message: 'slow server call'}),
        ],
        groups: [],
        next: expect.any(String),
      },
    })
    const table = plain(renderQuery(firstPage.data, 72))
    expect(table).toEqual([
      expect.stringMatching(/^time \(UTC\) +level +service +message$/),
      expect.stringMatching(
        new RegExp(`^\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d  info   ${service}  slow page call  durationMs=1200$`),
      ),
      expect.stringMatching(new RegExp(`warn   ${service}  slow server call  durationMs=9…$`)),
      `more: add --cursor ${firstPage.data.next}`,
    ])
    const marked = {
      ...firstPage.data,
      events: [
        ...firstPage.data.events,
        {
          ...firstPage.data.events[0],
          level: 'error',
          service: 'mark ✅',
          message: 'flagged ✅ a slow call from the page',
        },
      ],
    }
    const aligned = renderQuery(marked, 72).split('\n')
    const starts = ['message', 'slow page call', 'slow server call', 'flagged'].map((message, index) => {
      const line = aligned[index] ?? ''
      return stringWidth(line.slice(0, line.indexOf(message)))
    })
    expect(starts).toEqual([starts[0], starts[0], starts[0], starts[0]])
    expect(aligned.slice(1, 4).map((line) => stringWidth(line))).toEqual([72, 72, 72])
    const second = await cli([...paging, '--cursor', firstPage.data.next], {engine})
    expect(JSON.parse(second.stdout)).toMatchObject({
      ok: true,
      data: {events: [{message: 'quick server call'}], next: null},
    })

    const counted = await cli(['logs', 'query', ours, '--since', since, '--group-by', 'level', '--bucket', '1d'], {
      engine,
    })
    const day = `${since.slice(0, 10)}T00:00:00.000Z`
    expect(JSON.parse(counted.stdout)).toEqual({
      ok: true,
      data: {
        level: 'info',
        events: [],
        next: null,
        groups: [
          {keys: {level: 'warn'}, bucket: day, count: 2},
          {keys: {level: 'error'}, bucket: day, count: 1},
          {keys: {level: 'info'}, bucket: day, count: 1},
        ],
      },
    })
    expect(plain(renderQuery(JSON.parse(counted.stdout).data))).toEqual([
      'level  bucket                    count',
      `warn   ${day}  2`,
      `error  ${day}  1`,
      `info   ${day}  1`,
    ])

    const levels = await cli(['logs', 'fields', ours, '--key', 'level'], {engine})
    expect(JSON.parse(levels.stdout)).toEqual({
      ok: true,
      data: {
        keys: [],
        values: [
          {value: 'info', count: 2},
          {value: 'warn', count: 2},
          {value: 'error', count: 1},
        ],
      },
    })
    expect(plain(renderFields(JSON.parse(levels.stdout).data))).toEqual([
      'value  count',
      'info   2',
      'warn   2',
      'error  1',
    ])

    const unfinished = `${ours} && status >=`
    const refused = await cli(['logs', 'query', unfinished], {engine})
    expect(refused.exitCode).toBe(1)
    const refusal = JSON.parse(refused.stdout)
    expect(refusal).toEqual({
      ok: false,
      error: {
        kind: 'user',
        code: 'LOGS_WHERE',
        message: 'The logs where ends before the expression is complete.',
        hint: 'check the expression where the position points',
        position: unfinished.length,
        end: unfinished.length,
      },
    })
    const misspelt = `${ours} && statsu == 1`
    const unknown = JSON.parse((await cli(['logs', 'query', misspelt], {engine})).stdout)
    expect(unknown.error).toMatchObject({position: misspelt.indexOf('statsu'), end: misspelt.indexOf('statsu') + 6})
    const shown = await cliInTerminal(['logs', 'query', misspelt], engine)
    expect(shown.exitCode).toBe(1)
    const said = shown.lines.findIndex((line) => line.endsWith('Unknown field "statsu" in the logs where.'))
    expect(shown.lines.slice(said + 1, said + 3)).toEqual([
      `│  ${misspelt}`,
      `│  ${' '.repeat(misspelt.indexOf('statsu'))}^^^^^^`,
    ])
    expect(shown.lines).toContain('│  Code: LOGS_WHERE')

    const followed = await cli(['logs', 'query', 'data.plugin == "tanstack"', '--follow'], {engine})

    expect(followed.exitCode).not.toBe(0)
    expect(JSON.parse(followed.stdout)).toEqual({
      ok: false,
      error: expect.objectContaining({kind: 'user', message: 'Unknown flag --follow for conciv logs query.'}),
    })

    const before = await cli(['logs', 'level'], {engine})
    expect(JSON.parse(before.stdout)).toMatchObject({ok: true, data: {level: 'info', from: {level: 'config'}}})
    const raised = await cli(['logs', 'level', 'debug'], {engine})
    expect(JSON.parse(raised.stdout)).toMatchObject({ok: true, data: {level: 'debug', from: {level: 'global'}}})
    const switched = await cli(['logs', 'redact', 'on'], {engine})
    expect(JSON.parse(switched.stdout)).toMatchObject({ok: true, data: {redact: true, from: {redact: 'global'}}})
    const printed = await cli(['logs', 'redact'], {engine})
    expect(JSON.parse(printed.stdout)).toMatchObject({ok: true, data: {redact: true, from: {redact: 'global'}}})
    expect(await rpc.settings.all({scope: 'global', namespace: 'conciv'})).toMatchObject({
      value: {logLevel: 'debug', logRedact: true},
    })
  })
})
