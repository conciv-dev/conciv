import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Hint} from '../hints/hint.js'
import {readSrcTree} from '../identity/trees.js'
import type {KeyedFile} from '../model/opening.js'
import type {PropShape} from '../model/nodes.js'
import type {PageStamp} from '../page/stamps.js'
import {STAMPS_DEADLINE} from '../pairing/tolerances.js'
import type {CallerSession} from '../services/session.js'
import type {PageStamps} from './page.js'
import type {PageRef, SourcePlace, SourcedTarget} from './schemas.js'

const NOTHING = 0

const SITE = /^(?<file>.+):(?<line>\d+):(?<column>\d+)$/u

const NO_PLACES: readonly SourcedTarget[] = []

type SitePosition = {readonly file: string; readonly line: number; readonly column: number}

export const readSitePosition = (site: string): SitePosition | null => {
  const found = SITE.exec(site)?.groups
  if (found === undefined) return null
  const {file, line, column} = found
  if (file === undefined || line === undefined || column === undefined) return null
  return {file, line: Number(line), column: Number(column)}
}

const shaped = (shapes: readonly PropShape[]): SourcePlace['props'] =>
  shapes.map((shape) => ({name: shape.name, kind: shape.kind, values: [...shape.values]}))

export const readSourcePlaces = (input: {
  readonly hints: readonly Hint[]
  readonly stamps: readonly PageStamp[]
  readonly openings: readonly KeyedFile[]
  readonly route: string
}): readonly SourcedTarget[] => {
  const byNode = new Map(input.stamps.map((stamp) => [stamp.node, stamp] as const))
  const src = readSrcTree({stamps: input.stamps, openings: input.openings, route: input.route})
  const targets = new Map(
    input.hints.flatMap((hint) => ('target' in hint ? [[hint.target.key, hint.target] as const] : [])),
  )
  return [...targets.values()].map((target): SourcedTarget => {
    const stamp = byNode.get(target.key)
    const at = stamp === undefined ? null : readSitePosition(stamp.site)
    if (stamp === undefined || at === null) return {target, source: null}
    const authored = src.byKey[stamp.site]
    return {
      target,
      source: {
        file: at.file,
        line: at.line,
        column: at.column,
        component: authored?.component ?? stamp.tag,
        props: shaped(authored?.props ?? []),
      },
    }
  })
}

export const readPlaces = (input: {
  readonly hints: readonly Hint[]
  readonly session: CallerSession
  readonly page: PageRef
  readonly stamps: PageStamps
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
}): Effect.Effect<readonly SourcedTarget[], DesignError> =>
  Effect.gen(function* () {
    if (input.hints.length === NOTHING) return NO_PLACES
    const stamps = yield* input.stamps({session: input.session, page: input.page, deadline: STAMPS_DEADLINE})
    const files = [
      ...new Set(
        stamps.flatMap((stamp) => {
          const at = readSitePosition(stamp.site)
          return at === null ? [] : [at.file]
        }),
      ),
    ]
    const read = yield* Effect.forEach(files, input.openings)
    return readSourcePlaces({
      hints: input.hints,
      stamps,
      openings: read.filter((file) => file !== null),
      route: input.page.route,
    })
  })
