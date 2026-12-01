import {readdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {AMENDMENT_CLAIMS, amend, claim, readOriginals} from '../utils/amendment.js'
import {openSession} from '../utils/engine.js'
import {fingerprint, makeVariantWorkspace} from '../utils/variant-workspace.js'

describe('the spec tools in a Variant workspace', () => {
  test('the agent is offered spec_context and spec_record', async ({createEngine}) => {
    const engine = await openSession(createEngine, await makeVariantWorkspace())
    const [request] = await engine.requests()
    expect(request?.tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(['spec_context', 'spec_record']))
    expect(request?.tools.find((tool) => tool.name === 'spec_record')?.description).toMatch(
      /one entry per claim napl lists.*as long as the record.*re-anchor/s,
    )
  })

  test('spec_context reads the prompt, cuts sections at headings, and narrows to one section', async ({
    createEngine,
  }) => {
    const workspace = await makeVariantWorkspace('ctx', 'shop.fixture.test')
    const originals = await readOriginals(workspace.dir)
    await writeFile(
      join(workspace.dir, 'variant.napl'),
      `${originals.prompt}\n## Banner\n\nHide the cookie banner.\n\n## Footer\n\nHide the footer.\n`,
    )
    const engine = await openSession(createEngine, workspace)

    expect(await engine.session.tool('spec_context').call({})).toMatchObject({
      prompt: expect.stringContaining('# Variant for shop.fixture.test'),
      sections: [
        {id: 'variant-for-shop-fixture-test', title: 'Variant for shop.fixture.test', lines: [1, 4]},
        {id: 'banner', title: 'Banner', lines: [5, 8]},
        {id: 'footer', title: 'Footer', lines: [9, 11]},
      ],
    })
    expect(await engine.session.tool('spec_context').call({module: 'variant', section: 'banner'})).toEqual({
      prompt: '## Banner\n\nHide the cookie banner.\n',
      sections: [{id: 'banner', title: 'Banner', lines: [5, 8]}],
    })
  })

  test('spec_context names what exists when the module or section is unknown', async ({createEngine}) => {
    const engine = await openSession(createEngine, await makeVariantWorkspace())
    expect(await engine.session.tool('spec_context').failure({module: 'other'})).toMatchObject({
      message: expect.stringContaining('no module other (known: variant)'),
    })
    expect(await engine.session.tool('spec_context').failure({section: 'missing'})).toMatchObject({
      message: expect.stringContaining('no section missing (known: variant-for-fixture-test)'),
    })
  })

  test('spec_record checks accepted and refused maps four times and the head, the store and the files never move', async ({
    createEngine,
  }) => {
    const workspace = await makeVariantWorkspace()
    const {dir, napl, head} = workspace
    await amend(dir, await readOriginals(dir))
    const engine = await openSession(createEngine, workspace)
    const before = await fingerprint(dir)
    const headFile = join(dir, '.napl/store/HEAD')
    const headBytes = await readFile(headFile)
    const record = (module: string, attribution: typeof AMENDMENT_CLAIMS) =>
      engine.session.tool('spec_record').call({module, attribution, summary: 'hide the cookie banner'})

    expect([
      await record('variant', AMENDMENT_CLAIMS),
      await record('variant', [claim([1, 99], 'src/overlay.ts', [1, 1])]),
      await record('nope', []),
      await record('variant', AMENDMENT_CLAIMS),
    ]).toEqual([
      {outcome: 'checked', naplOutcome: 'would-stage'},
      {outcome: 'refused', naplOutcome: 'invalid-candidate'},
      {outcome: 'refused', naplOutcome: 'mapping-integrity'},
      {outcome: 'checked', naplOutcome: 'would-stage'},
    ])
    expect(await napl.head()).toBe(head)
    expect(await readFile(headFile)).toEqual(headBytes)
    expect(await fingerprint(dir)).toBe(before)
  })

  test.for<[string, Record<string, unknown>]>([
    ['a claim file that climbs out of the workspace', {attribution: [claim([1, 1], '../x.ts', [1, 1])]}],
    ['an absolute claim file', {attribution: [claim([1, 1], '/etc/passwd', [1, 1])]}],
    ['a reversed line pair', {attribution: [claim([3, 1], 'src/overlay.ts', [1, 1])]}],
    [
      'a claim in the wrong direction',
      {attribution: [{...claim([1, 1], 'src/overlay.ts', [1, 1]), direction: 'code_to_prompt'}]},
    ],
    ['a prompt event id that is not a ULID', {promptEventId: 'event-1'}],
    ['an unknown key', {extra: true}],
    ['no module', {module: undefined}],
  ])('spec_record rejects %s', async ([, patch], {createEngine}) => {
    const workspace = await makeVariantWorkspace()
    const engine = await openSession(createEngine, workspace)
    const failure = await engine.session
      .tool('spec_record')
      .failure({module: 'variant', attribution: [], summary: 's', ...patch})
    expect(failure.tool).toBe('spec_record')
    expect(await workspace.napl.head()).toBe(workspace.head)
  })

  test('spec_record takes a ULID prompt event id and two checks at once', async ({createEngine}) => {
    const workspace = await makeVariantWorkspace()
    await amend(workspace.dir, await readOriginals(workspace.dir))
    const engine = await openSession(createEngine, workspace)
    const record = () =>
      engine.session.tool('spec_record').call({
        module: 'variant',
        attribution: AMENDMENT_CLAIMS,
        summary: 'hide the cookie banner',
        promptEventId: '01HZX3Q8R5V7M2N4P6K9D0E1FG',
      })

    expect(await Promise.all([record(), record()])).toEqual([
      {outcome: 'checked', naplOutcome: 'would-stage'},
      {outcome: 'checked', naplOutcome: 'would-stage'},
    ])
    expect(await readdir(join(workspace.dir, '.napl-tmp'))).toEqual([])
  })

  test('spec_record refuses to run outside a Variant workspace', async ({createEngine}) => {
    const {bin} = await makeVariantWorkspace()
    const engine = await createEngine({plugins: [['@internal/plugin-napl', {bin}]]})
    const failure = await engine.session.tool('spec_record').failure({module: 'variant', attribution: [], summary: 's'})
    expect(failure).toMatchObject({message: expect.stringContaining('not a Variant workspace')})
  })
})
