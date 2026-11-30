import {readFile, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {z} from 'zod'
import type {AttributionClaim} from '../../src/contracts/tools.js'
import {createNaplDriver, NAPL_OUTCOMES} from '../../src/driver.js'
import {AMENDMENT_CLAIMS, amend, claim, readOriginals} from '../utils/amendment.js'
import {CommitSchema, README_URL, SnapshotSchema, StateSchema} from '../utils/napl-documents.js'
import {fingerprint, makeVariantWorkspace} from '../utils/variant-workspace.js'

describe('the driver against the real napl binary', () => {
  test('a check with a valid map is accepted and writes nothing: head, store and files are byte-equal', async () => {
    const {dir, napl, head} = await makeVariantWorkspace()
    await amend(dir, await readOriginals(dir))
    const before = await fingerprint(dir)

    const checked = await napl.add({module: 'variant', attribution: AMENDMENT_CLAIMS, check: true})

    expect(checked).toMatchObject({exitCode: 0, naplOutcome: 'would-stage', json: {staged: false}})
    expect(checked.argv).toEqual([
      'add',
      '--module',
      'variant',
      '--target',
      'typescript',
      '--check',
      '--attribution',
      expect.stringMatching(/^\.napl-tmp\/attribution-.*\.yaml$/),
    ])
    expect(await napl.head()).toBe(head)
    expect(await fingerprint(dir)).toBe(before)
    expect(await readdir(join(dir, '.napl-tmp'))).toEqual([])
  })

  test('a check with no claims passes no attribution file', async () => {
    const {napl} = await makeVariantWorkspace()
    const checked = await napl.add({module: 'variant', attribution: [], check: true})
    expect(checked.argv).toEqual(['add', '--module', 'variant', '--target', 'typescript', '--check'])
    expect(checked.exitCode).toBe(0)
  })

  test.for<[string, AttributionClaim]>([
    ['a prompt range past the body', claim([1, 40], 'src/overlay.ts', [1, 1])],
    ['a file range past the file', claim([1, 1], 'src/overlay.ts', [1, 90])],
    ['a file the module does not own', claim([1, 1], 'package.json', [1, 1])],
    ['a file that does not exist', claim([1, 1], 'src/missing.ts', [1, 1])],
  ])('a refused check for %s carries napl outcome invalid-candidate and leaves the head alone', async ([, bad]) => {
    const {napl, head} = await makeVariantWorkspace()
    const refused = await napl.add({module: 'variant', attribution: [bad], check: true})
    expect(refused.exitCode).not.toBe(0)
    expect(refused.naplOutcome).toBe('invalid-candidate')
    expect(refused.json).toMatchObject({detail: expect.any(String), outcome: 'invalid-candidate'})
    expect(await napl.head()).toBe(head)
  })

  test('every outcome the suite sees is a token the README lists', async () => {
    const {napl} = await makeVariantWorkspace()
    const refused = await napl.add({module: 'nope', attribution: [], check: true})
    const seen = [
      refused.naplOutcome,
      (await napl.show('not-an-object')).naplOutcome,
      (await napl.query([])).naplOutcome,
      (await napl.init()).naplOutcome,
    ]
    expect(seen).toEqual(['mapping-integrity', 'store-integrity', 'query-error', 'already_initialized'])
    const readme = await readFile(README_URL, 'utf8')
    expect(NAPL_OUTCOMES.filter((token) => !readme.includes(`\`${token}\``))).toEqual([])
  })

  test('a claim file that climbs, is absolute or holds whitespace never reaches napl', async () => {
    const {napl} = await makeVariantWorkspace()
    for (const file of ['../outside.ts', '/etc/passwd', 'src/a b.ts', 'src//x.ts', './src/x.ts']) {
      const attribution = [claim([1, 1], file, [1, 1])]
      await expect(napl.add({module: 'variant', attribution, check: true})).rejects.toThrow('relative')
    }
  })

  test('discard: restore repairs the generated file, leaves the edited prompt, and the committed prompt is readable through show and catFile', async () => {
    const {dir, napl} = await makeVariantWorkspace()
    const originals = await readOriginals(dir)
    await amend(dir, originals)

    const planned = await napl.restore({target: 'typescript', apply: false})
    expect(planned).toMatchObject({exitCode: 0, naplOutcome: 'plan'})
    expect(await readFile(join(dir, 'src/overlay.ts'), 'utf8')).not.toBe(originals.overlay)

    const restored = await napl.restore({target: 'typescript', apply: true})
    expect(restored.exitCode).toBe(0)
    const promptByteEqualToHead = (await readFile(join(dir, 'variant.napl'), 'utf8')) === originals.prompt
    expect(await readFile(join(dir, 'src/overlay.ts'), 'utf8')).toBe(originals.overlay)
    expect(promptByteEqualToHead).toBe(false)

    const snapshot = SnapshotSchema.parse((await napl.show()).json)
    const state = StateSchema.parse((await napl.show(snapshot.body.states[0]?.state)).json)
    expect((await napl.catFile(state.body.prompt)).stdout).toBe(originals.prompt)
  })

  test('an amendment is staged, committed with a message and blamed, and the head moves once', async () => {
    const {dir, napl, head} = await makeVariantWorkspace()
    await amend(dir, await readOriginals(dir))

    const staged = await napl.add({module: 'variant', attribution: AMENDMENT_CLAIMS, check: false})
    expect(staged).toMatchObject({exitCode: 0, naplOutcome: 'staged'})
    expect(await napl.head()).toBe(head)

    const committed = await napl.commit({message: 'hide the cookie banner'})
    expect(committed).toMatchObject({exitCode: 0, naplOutcome: 'success'})
    const next = await napl.head()
    expect(next).not.toBeNull()
    expect(next).not.toBe(head)

    const transition = CommitSchema.parse(committed.json).outcomes[0]?.report.transition ?? ''
    expect(await napl.show(transition)).toMatchObject({json: {notes: [{note: 'hide the cookie banner'}]}})
    expect(await napl.blame('src/overlay.ts')).toMatchObject({json: {tracked: true, drift: false}})
    expect((await napl.status()).json).toMatchObject({head: next, pending: []})
  })

  test('a deletion is recorded by a one-entry re-anchor, and the dropped-claim map is refused', async () => {
    const {dir, napl} = await makeVariantWorkspace()
    const originals = await readOriginals(dir)
    const survivors = [claim([1, 3], 'src/overlay.ts', [1, 2]), claim([1, 1], 'src/overlay.ts', [1, 1])]
    const sentence = claim([5, 5], 'src/overlay.ts', [3, 3])
    await amend(dir, originals)
    await napl.add({module: 'variant', attribution: [...survivors, sentence], check: false})
    await napl.commit({message: 'hide the cookie banner'})
    await writeFile(join(dir, 'variant.napl'), originals.prompt)
    await writeFile(join(dir, 'src/overlay.ts'), originals.overlay)

    const dropped = await napl.add({module: 'variant', attribution: survivors, check: true})
    expect(dropped).toMatchObject({naplOutcome: 'invalid-candidate'})
    expect(dropped.exitCode).not.toBe(0)

    const reanchored = await napl.add({
      module: 'variant',
      attribution: [claim([3, 3], 'src/overlay.ts', [3, 3])],
      check: false,
    })
    expect(reanchored).toMatchObject({exitCode: 0, naplOutcome: 'staged'})
    expect((await napl.commit({message: 'delete the sentence'})).exitCode).toBe(0)
    expect((await napl.status()).json).toMatchObject({pending: [], modules: [{attribution: {status: 'fresh'}}]})
  })

  test('a note with a JSON body is attached to a transition', async () => {
    const {napl} = await makeVariantWorkspace()
    const first = z.looseObject({transition: z.string()}).parse((await napl.query(['.history[0]', '-c'])).json)

    const noted = await napl.notesAdd({ref: first.transition, json: {promptEventId: '01JTEST'}})

    expect(noted).toMatchObject({exitCode: 0, naplOutcome: 'success'})
    expect((await napl.show(first.transition)).json).toMatchObject({notes: [{note: '{"promptEventId":"01JTEST"}'}]})
  })

  test('a binary that is not there fails loudly instead of reporting a napl outcome', async () => {
    const {dir} = await makeVariantWorkspace()
    const missing = createNaplDriver({bin: join(dir, 'no-such-napl'), cwd: dir})
    await expect(missing.status()).rejects.toThrow('napl could not run')
  })
})
