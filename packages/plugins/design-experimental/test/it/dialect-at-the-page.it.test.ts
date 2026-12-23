import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Context, Effect, Layer, Ref} from 'effect'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {describe, expect, it} from 'vitest'
import {GET_DEADLINE} from '../../src/pairing/tolerances.js'
import type {Dialect, TokenRole} from '../../src/model/dialect.js'
import type {CssomNode} from '../../src/model/nodes.js'
import {Vocabulary} from '../../src/services/vocabulary.js'
import type {BundlerHarvest} from '../../src/vocabulary/css-harvest.js'
import {projectVocabularyLayer} from '../../src/vocabulary/project-vocabulary.js'
import {PLAYGROUND_PAIRS, PLAYGROUND_PROJECT} from '../utils/playground/playground-pair.js'
import {corpusMeasurer} from '../utils/corpus/measurer.js'

describe('the dialect a check reads is the dialect the page states, not the one its stylesheets state alone', () => {
  const FIRST = 0

  const namesWithRole = (dialect: Dialect, role: TokenRole): readonly string[] =>
    dialect.tokens.flatMap((token) => (token.roles.includes(role) ? [token.name] : []))

  const readBothWays = async (nodes: readonly CssomNode[]) =>
    Effect.runPromise(
      Effect.gen(function* read() {
        const harvest = yield* Ref.make<BundlerHarvest>(new Map())
        const built = yield* Layer.build(
          projectVocabularyLayer({root: PLAYGROUND_PROJECT, harvest}).pipe(
            Layer.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer)),
          ),
        )
        const vocabulary = Context.get(built, Vocabulary)
        return {files: yield* vocabulary.spoken(), page: yield* vocabulary.spokenAt({nodes})}
      }).pipe(Effect.scoped, Effect.orDie),
    )

  it('gives a token the role the page uses it for, where the stylesheets only ever use it to define another token', async () => {
    const pair = PLAYGROUND_PAIRS[FIRST]
    expect(pair, 'the playground names the pair this reads').toBeDefined()
    if (pair === undefined) return
    const reading = await Effect.runPromise(
      corpusMeasurer
        .read({
          session: SessionId.make('ses_dialect_at_the_page'),
          page: {route: pair.route, tab: pair.tab},
          widths: [pair.width],
          boundaries: [],
          region: null,
          deadline: GET_DEADLINE,
        })
        .pipe(Effect.orDie),
    )
    const nodes: readonly CssomNode[] = reading.value.flatMap((one) => Object.values(one.cssom.byKey))

    expect(
      nodes.length,
      'the page is read the way a check reads it, so what this compares is the dialect a check would be made against',
    ).toBeGreaterThan(FIRST)

    const read = await readBothWays(nodes)

    expect(
      read.files.tokens.map((token) => token.name),
      'both readings name the same tokens, so what differs between them is what each knows those tokens are for',
    ).toEqual(read.page.tokens.map((token) => token.name))

    expect(
      namesWithRole(read.files, 'radius'),
      'the stylesheets use --radius only to define --radius-sm, --radius-md, --radius-lg and --radius-xl, and a custom property is no role, so reading the files alone the project names no radius token at all',
    ).toEqual([])

    expect(
      namesWithRole(read.page, 'radius'),
      'the page itself writes border-radius through that token, which is a use with a role, so the reading the check is made against does name one',
    ).toEqual(['--radius'])

    expect(
      namesWithRole(read.files, 'color').length,
      'colour is the case where the files can answer alone, because a declaration of a colour names its own role where a declaration of a length cannot: --radius: 0.625rem could be a radius or a gap, while --background: oklch(1 0 0) is a colour whatever uses it, so the gap between the two readings is real for radius and closed for colour',
    ).toBeGreaterThan(FIRST)
    expect(
      namesWithRole(read.page, 'color').length,
      'and the page states those too, so a reader asking either question of one page gets one answer',
    ).toBeGreaterThan(FIRST)
  })
})
