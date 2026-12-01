import {createHash, createHmac} from 'node:crypto'
import {existsSync, linkSync, readdirSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import type {ExportCounts} from '../../../src/x03/export.js'
import {callCli, spawnCli} from '../../utils/x03/cli.js'
import {COUNTS, exportArgs, freshOut, readEvents, REDACTED, RUN_INSTANT, WORKTREE} from '../../utils/x03/export-args.js'
import {consentFile, FIXTURE_CONSENT, promptLines, SALT, symlinkTo, writeStore} from '../../utils/x03/store.js'

describe('the consent-gated exporter, started the way an owner starts it', () => {
  test('a run without --consent exits 3 with consent-missing, reads no store and writes nothing', () => {
    const out = freshOut()
    const outcome = spawnCli([
      'export',
      ...exportArgs(out, {consent: undefined, store: join(tempDir('none-'), 'absent')}),
    ])
    expect(outcome.code).toBe(3)
    expect(outcome.err).toContain('consent-missing')
    expect(outcome.out).toBe('')
    expect(existsSync(out)).toBe(false)
    expect(existsSync(`${out}.partial`)).toBe(false)
  })

  test('a granted run writes one schema-valid, hash-true, identifier-free event per answered prompt and prints the counts', () => {
    const out = freshOut()
    const outcome = spawnCli(['export', ...exportArgs(out)])
    expect(outcome.code).toBe(0)
    expect(JSON.parse(outcome.out)).toEqual(COUNTS)
    expect(outcome.err).toContain('UNDECIDED: needs consented store (5 of 200 exported)')

    const events = readEvents(out)
    expect(events).toHaveLength(COUNTS.exported)
    for (const event of events) {
      expect(createHash('sha256').update(String(event.text), 'utf8').digest('hex')).toBe(event.textSha256)
    }
    const identifiers = events.map(({text: _text, ...rest}) => JSON.stringify(rest)).join('\n')
    expect(identifiers.match(/@|\/home\/|\/Users\//g)).toBeNull()
    expect(identifiers).not.toMatch(/fixtureuser|fixture-owner/)
    expect(identifiers).toContain('"model":"claude-haiku-20260101"')
    expect(events.map((event) => event.principalId)).toEqual(
      Array(5).fill(createHmac('sha256', SALT).update('fixture-owner').digest('hex')),
    )
    const texts = events.map((event) => String(event.text))
    expect(texts.find((text) => text.includes('cookie banner'))).toContain('dev@example.test')
    expect(texts.find((text) => text.includes('cookie banner'))).toContain('/home/fixtureuser/shop/src/banner.css')
    expect(texts).not.toContain('What does the banner do?')
    expect(events.map((event) => event.source)).toContainEqual({
      transcriptRef: '11111111-1111-4111-8111-111111111111#a0000001-0000-4000-8000-000000000001',
    })
  })

  test('two runs on the same store with the same salt write identical bytes, and another salt changes every pseudonym', () => {
    const [first, second, other] = [freshOut(), freshOut(), freshOut()]
    expect(spawnCli(['export', ...exportArgs(first)]).code).toBe(0)
    expect(spawnCli(['export', ...exportArgs(second)]).code).toBe(0)
    expect(spawnCli(['export', ...exportArgs(other, {salt: 'another-salt-0123456789'})]).code).toBe(0)
    expect(readFileSync(first, 'utf8')).toBe(readFileSync(second, 'utf8'))
    const [kept, changed] = [readEvents(first)[0], readEvents(other)[0]]
    expect(changed?.principalId).not.toBe(kept?.principalId)
    expect(changed?.workspaceId).not.toBe(kept?.workspaceId)
    expect(changed?.id).not.toBe(kept?.id)
  })
})

describe('the consent gate and the output rules', () => {
  test.for<[string, Record<string, unknown> | 'not json' | 'missing']>([
    ['a consent file that does not exist', 'missing'],
    ['a consent file that is not JSON', 'not json'],
    ['a scope other than x03-stage-a', {scope: 'x03-stage-b'}],
    ['no owner', {owner: ''}],
    ['a grant that is not a date', {grantedAt: 'yesterday'}],
    ['a grant dated after the run', {grantedAt: '2099-02-01T00:00:00.000Z', expiresAt: undefined}],
    ['a consent that expired', {expiresAt: '2026-11-15T00:00:00.000Z'}],
    ['a consent that expires at the very instant of the run', {expiresAt: RUN_INSTANT}],
  ])('%s is refused with exit 3 and no file', async ([, consent]) => {
    const out = freshOut()
    const dir = tempDir('consent-')
    const file = join(dir, 'consent.json')
    if (consent === 'not json') writeFileSync(file, '{owner')
    if (typeof consent === 'object')
      writeFileSync(file, JSON.stringify({...JSON.parse(readFileSync(FIXTURE_CONSENT, 'utf8')), ...consent}))
    const outcome = await callCli(['export', ...exportArgs(out, {consent: file})], new Date(RUN_INSTANT))
    expect(outcome.code).toBe(3)
    expect(outcome.err).toContain('consent-missing')
    expect(existsSync(out)).toBe(false)
  })

  test.for<[string, Record<string, unknown>]>([
    ['a grant dated at the very instant of the run', {grantedAt: RUN_INSTANT, expiresAt: undefined}],
    ['an expiry one millisecond after the run', {expiresAt: '2026-11-30T00:00:00.001Z'}],
  ])('%s is accepted', async ([, patch]) => {
    const out = freshOut()
    const outcome = await callCli(['export', ...exportArgs(out, {consent: consentFile(patch)})], new Date(RUN_INSTANT))
    expect(outcome.code).toBe(0)
    expect(existsSync(out)).toBe(true)
  })

  test('a consent without an expiry is accepted, and an output inside a git working tree is refused with exit 4', async () => {
    const open = consentFile({expiresAt: undefined})
    const inside = join(WORKTREE, 'apps', 'spike-rig', 'x03-events.jsonl')
    const refused = await callCli(['export', ...exportArgs(inside, {consent: open})])
    expect(refused.code).toBe(4)
    expect(refused.err).toContain('output-inside-repo')
    expect(existsSync(inside)).toBe(false)
    const accepted = await callCli(['export', ...exportArgs(freshOut(), {consent: open})])
    expect(accepted.code).toBe(0)
  })

  test.for<[string, Record<string, string | undefined>]>([
    ['a salt shorter than 16 characters', {salt: 'short'}],
    ['no salt', {salt: undefined}],
    ['no store', {store: undefined}],
    ['no output path', {out: undefined}],
    ['a store directory that does not exist', {store: '/nonexistent/x03-store'}],
    ['a store that is a file', {store: FIXTURE_CONSENT}],
  ])('%s is a usage error, exit 2', async ([, overrides]) => {
    const out = freshOut()
    const outcome = await callCli(['export', ...exportArgs(out, {out, ...overrides})])
    expect(outcome.code).toBe(2)
    expect(existsSync(out)).toBe(false)
  })

  test.for<[string, number, number]>([
    ['exactly 8192 bytes is exported whole', 8192, 0],
    ['8193 bytes is skipped, never truncated', 8193, 1],
  ])('the byte cap: %s', async ([, bytes, skipped]) => {
    const text = 'x'.repeat(bytes)
    const store = writeStore({'p/s1.jsonl': promptLines('s1', [{text, answered: true}])})
    const out = freshOut()
    const outcome = await callCli(['export', ...exportArgs(out, {store, consent: consentFile()})])
    expect(JSON.parse(outcome.out)).toEqual({exported: 1 - skipped, skippedOversize: skipped, skippedNoTranscript: 0})
    expect(existsSync(out) ? readEvents(out).map((event) => String(event.text).length) : []).toEqual(
      skipped === 1 ? [] : [bytes],
    )
  })

  test('a resumed session that repeats a prompt exports it once', async () => {
    const lines = promptLines('s1', [{text: 'Hide the banner', answered: true}])
    const store = writeStore({'p/s1.jsonl': lines, 'p/s2.jsonl': lines.replaceAll('s1', 's2')})
    const out = freshOut()
    const outcome = await callCli(['export', ...exportArgs(out, {store, consent: consentFile()})])
    expect(JSON.parse(outcome.out)).toEqual({exported: 1, skippedOversize: 0, skippedNoTranscript: 0})
    expect(readEvents(out).map((event) => event.source)).toEqual([
      {transcriptRef: 's1#c0000000-0000-4000-8000-000000000001'},
    ])
  })

  test('the cap counts UTF-8 bytes, not characters', async () => {
    const store = writeStore({
      'p/s1.jsonl': promptLines('s1', [
        {text: '\u{1F600}'.repeat(2048), answered: true},
        {text: '\u{1F600}'.repeat(2049), answered: true},
      ]),
    })
    const outcome = await callCli(['export', ...exportArgs(freshOut(), {store, consent: consentFile()})])
    expect(JSON.parse(outcome.out)).toEqual({exported: 1, skippedOversize: 1, skippedNoTranscript: 0})
  })
})

describe('what an export may never carry or overwrite', () => {
  test.for<[string, string | null, string]>([
    ['a Unix home path', '/home/bob/models/llama.gguf', REDACTED],
    ['a runner prefix on a macOS path', 'ollama:/Users/bob/m.bin', REDACTED],
    ['a Windows path', 'C:\\Users\\bob\\m', REDACTED],
    ['an id with a space', 'my model', REDACTED],
    ['an id of 65 characters', 'm'.repeat(65), REDACTED],
    ['an empty id', '', REDACTED],
    ['an answer that records no model', null, 'unknown'],
    ['an id of 64 characters', 'm'.repeat(64), 'm'.repeat(64)],
    ['a dated id written with an at sign', 'claude-3@20240229', 'claude-3-20240229'],
    ['a runner id with a tag', 'ollama:llama3.1-8b', 'ollama:llama3.1-8b'],
  ])('the model id from %s is written safely', ([, model, written]) => {
    const store = writeStore({'p/s1.jsonl': promptLines('s1', [{text: 'Hide it', answered: true, model}])})
    const out = freshOut()
    expect(spawnCli(['export', ...exportArgs(out, {store, consent: consentFile()})]).code).toBe(0)
    const [event] = readEvents(out)
    expect(event).toMatchObject({harness: {id: 'claude', model: written}})
    const identifiers = JSON.stringify({...event, text: ''})
    expect(identifiers.match(/@|\/|\\|\/home\/|\/Users\//g)).toBeNull()
  })

  test.for<[string, string]>([
    ['whitespace around the text', '  Hide the banner  \n'],
    ['CRLF line breaks and an emoji', 'Hide it\r\nthen \u{1F600} caf\u00E9\r\n'],
  ])('the hash covers %s exactly as written', ([, text]) => {
    const store = writeStore({'p/s1.jsonl': promptLines('s1', [{text, answered: true}])})
    const out = freshOut()
    expect(spawnCli(['export', ...exportArgs(out, {store, consent: consentFile()})]).code).toBe(0)
    const [event] = readEvents(out)
    expect(event?.text).toBe(text)
    expect(event?.textSha256).toBe(createHash('sha256').update(text, 'utf8').digest('hex'))
  })

  test.for<[string, string, string, number, ExportCounts]>([
    [
      'the unanswered copy sorts first',
      'a.jsonl',
      'b.jsonl',
      10,
      {exported: 1, skippedOversize: 0, skippedNoTranscript: 0},
    ],
    [
      'the unanswered copy sorts last',
      'b.jsonl',
      'a.jsonl',
      10,
      {exported: 1, skippedOversize: 0, skippedNoTranscript: 0},
    ],
    [
      'the unanswered copy of an oversize prompt sorts first',
      'a.jsonl',
      'b.jsonl',
      8193,
      {exported: 0, skippedOversize: 1, skippedNoTranscript: 0},
    ],
  ])(
    'a resumed copy that was cut short never hides the answered one: %s',
    async ([, shortName, fullName, bytes, counts]) => {
      const text = 'x'.repeat(bytes)
      const store = writeStore({
        [`p/${shortName}`]: promptLines('s1', [{text, answered: false}]),
        [`p/${fullName}`]: promptLines('s2', [{text, answered: true}]),
      })
      const outcome = await callCli(['export', ...exportArgs(freshOut(), {store, consent: consentFile()})])
      expect(JSON.parse(outcome.out)).toEqual(counts)
    },
  )

  describe('--out aimed at the owner own files', () => {
    type Own = {store: string; consent: string; transcript: string}
    type Aim = {out: string; store?: string; consent?: string}
    test.for<[string, (own: Own) => Aim]>([
      ['a transcript in the store', (own) => ({out: own.transcript})],
      ['a new file inside the store', (own) => ({out: join(own.store, 'p', 'new.jsonl')})],
      [
        'a new file in a store directory whose name starts with two dots',
        (own) => ({out: join(own.store, '..x', 'new.jsonl')}),
      ],
      ['the store directory itself', (own) => ({out: own.store})],
      ['the consent file', (own) => ({out: own.consent})],
      ['a symlink to a transcript', (own) => ({out: symlinkTo(own.transcript)})],
      ['a symlink to the consent file', (own) => ({out: symlinkTo(own.consent)})],
      [
        'a new file in a symlinked directory of the store',
        (own) => ({out: join(symlinkTo(join(own.store, 'p')), 'new.jsonl')}),
      ],
      ['a symlink to the store directory', (own) => ({out: symlinkTo(own.store)})],
      [
        'the consent file when --consent is a symlink to it',
        (own) => ({out: own.consent, consent: symlinkTo(own.consent)}),
      ],
      [
        'a new file in the store when --store is a symlink to it',
        (own) => ({out: join(own.store, 'p', 'new.jsonl'), store: symlinkTo(own.store)}),
      ],
      [
        'a fresh path whose .partial is a planted symlink to a transcript',
        (own) => {
          const out = freshOut()
          symlinkSync(own.transcript, `${out}.partial`)
          return {out}
        },
      ],
    ])('%s is refused with exit 5 and nothing is written', async ([, aim]) => {
      const store = writeStore({
        'p/s1.jsonl': promptLines('s1', [{text: 'Hide it', answered: true}]),
        '..x/s2.jsonl': promptLines('s2', [{text: 'Hide it too', answered: true}]),
      })
      const own = {store, consent: consentFile(), transcript: join(store, 'p', 's1.jsonl')}
      const aimed = aim(own)
      const snapshot = () => [
        readFileSync(own.transcript, 'utf8'),
        readFileSync(own.consent, 'utf8'),
        readdirSync(join(store, 'p')).join(),
        readdirSync(join(store, '..x')).join(),
        existsSync(`${aimed.out}.partial`),
      ]
      const before = snapshot()
      const outcome = await callCli([
        'export',
        ...exportArgs(aimed.out, {store: aimed.store ?? store, consent: aimed.consent ?? own.consent}),
      ])
      expect(outcome.code).toBe(5)
      expect(outcome.err).toContain('output-on-owner-file')
      expect(outcome.out).toBe('')
      expect(snapshot()).toEqual(before)
    })

    test.for<[string, (own: Own, partial: string) => void]>([
      ['a hardlink to the consent file', (own, partial) => linkSync(own.consent, partial)],
      ['a dangling symlink into the store', (own, partial) => symlinkSync(join(own.store, 'planted.jsonl'), partial)],
    ])('a planted .partial that is %s is replaced, never written through', async ([, plant]) => {
      const store = writeStore({'p/s1.jsonl': promptLines('s1', [{text: 'Hide it', answered: true}])})
      const own = {store, consent: consentFile(), transcript: join(store, 'p', 's1.jsonl')}
      const out = freshOut()
      plant(own, `${out}.partial`)
      const before = [
        readFileSync(own.consent, 'utf8'),
        readFileSync(own.transcript, 'utf8'),
        readdirSync(store).join(),
      ]
      const outcome = await callCli(['export', ...exportArgs(out, {store, consent: own.consent})])
      expect(outcome.code).toBe(0)
      expect(readEvents(out)).toHaveLength(1)
      expect([
        readFileSync(own.consent, 'utf8'),
        readFileSync(own.transcript, 'utf8'),
        readdirSync(store).join(),
      ]).toEqual(before)
      expect(existsSync(join(store, 'planted.jsonl'))).toBe(false)
    })

    test('an output beside the store whose name starts with the store name is accepted', async () => {
      const store = writeStore({'p/s1.jsonl': promptLines('s1', [{text: 'Hide it', answered: true}])})
      const out = join(`${store}-out`, 'events.jsonl')
      const outcome = await callCli(['export', ...exportArgs(out, {store, consent: consentFile()})])
      expect(outcome.code).toBe(0)
      expect(readEvents(out)).toHaveLength(1)
    })
  })
})
