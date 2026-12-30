import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import type {Hint} from '../hints/hint.js'
import type {Edge} from '../model/edge.js'
import {CATALOGUED} from '../components/rank.js'
import {readSrcTree} from '../identity/trees.js'
import type {PropShape} from '../model/nodes.js'
import type {PageStamp} from '../page/stamps.js'
import type {KeyedFile} from '../model/opening.js'
import type {DesignError} from '../errors/errors.js'
import type {Component} from '../model/component.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {codeComponentKey} from '../components/fom-com.js'
import {ProjectComponents} from '../services/components.js'
import type {PlacedComponent, SourcedTarget, SourcePlace} from './schemas.js'

const NOTHING = 0

const SITE = /^(?<file>.+):(?<line>\d+):(?<column>\d+)$/u

const NO_PLACES: readonly SourcedTarget[] = []

const NO_COMPONENTS: readonly Component[] = []

const UNSTAMPED_PAGE =
  'this run read no stamp anywhere on the page, so no page node was looked up here; a place is read through the stamps the dev server writes into the page as it builds it, and a page served without that step carries none of them'

const SAID_STALE = 5

type SitePosition = {readonly file: string; readonly line: number; readonly column: number}

const readSitePosition = (site: string): SitePosition | null => {
  const found = SITE.exec(site)?.groups
  if (found === undefined) return null
  const {file, line, column} = found
  if (file === undefined || line === undefined || column === undefined) return null
  return {file, line: Number(line), column: Number(column)}
}

const shaped = (shapes: readonly PropShape[]): SourcePlace['props'] =>
  shapes.map((shape) => ({name: shape.name, kind: shape.kind, values: [...shape.values]}))

const stands = (one: Edge, other: Edge): boolean =>
  other.confidence > one.confidence || (other.confidence === one.confidence && other.margin > one.margin)

const namedByDesign = (correspondence: readonly Edge[]): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const edge of correspondence) {
    if (edge.kind !== 'fom-com') continue
    const standing = held.get(edge.left.key)
    if (standing === undefined || stands(standing, edge)) held.set(edge.left.key, edge)
  }
  return held
}

const placedComponent = (input: {
  readonly edge: Edge
  readonly components: ReadonlyMap<string, Component>
}): PlacedComponent => {
  const found = input.components.get(input.edge.right.key)
  if (found === undefined)
    return {
      state: 'stale',
      key: input.edge.right.key,
      relation: input.edge.relation,
      confidence: input.edge.confidence,
    }
  return {
    state: 'named',
    name: found.name,
    importLine: found.importLine,
    specifier: found.specifier,
    exported: found.exported,
    relation: input.edge.relation,
    confidence: input.edge.confidence,
    rank: found.rank,
    renders: found.renders,
  }
}

type Sought = {readonly target: Ref; readonly design: Ref | null}

const soughtBy = (input: {readonly hints: readonly Hint[]; readonly also: readonly Ref[]}): readonly Sought[] => {
  const held = new Map<string, Sought>()
  for (const hint of input.hints) {
    if (!('target' in hint) || held.has(hint.target.key)) continue
    held.set(hint.target.key, {target: hint.target, design: hint.design})
  }
  for (const target of input.also) if (!held.has(target.key)) held.set(target.key, {target, design: null})
  return [...held.values()]
}

export const readSourcePlaces = (input: {
  readonly hints: readonly Hint[]
  readonly also: readonly Ref[]
  readonly stamps: readonly PageStamp[]
  readonly openings: readonly KeyedFile[]
  readonly route: string
  readonly correspondence: readonly Edge[]
  readonly components: readonly Component[]
}): readonly SourcedTarget[] => {
  const byNode = new Map(input.stamps.map((stamp) => [stamp.node, stamp] as const))
  const src = readSrcTree({stamps: input.stamps, openings: input.openings, route: input.route})
  const named = namedByDesign(input.correspondence)
  const catalogued = new Map(input.components.map((component) => [codeComponentKey(component), component] as const))
  const unread = input.stamps.length === NOTHING ? UNSTAMPED_PAGE : null
  return soughtBy(input).map((sought): SourcedTarget => {
    const {target} = sought
    const edge = sought.design === null ? undefined : named.get(sought.design.key)
    const component = edge === undefined ? null : placedComponent({edge, components: catalogued})
    const stamp = byNode.get(target.key)
    const at = stamp === undefined ? null : readSitePosition(stamp.site)
    if (stamp === undefined || at === null) return {target, source: null, component, unread}
    const authored = src.byKey[stamp.site]
    return {
      target,
      component,
      unread,
      source: {
        file: at.file,
        line: at.line,
        column: at.column,
        component: authored?.component ?? authored?.element ?? stamp.tag,
        props: shaped(authored?.props ?? []),
      },
    }
  })
}

const sayStale = (places: readonly SourcedTarget[], route: string): Effect.Effect<void> => {
  const stale = places.flatMap((place) => (place.component?.state === 'stale' ? [place.component.key] : []))
  return stale.length === NOTHING
    ? Effect.void
    : Log.warn(
        'design related a design node to a component the catalog no longer exports under that name, so the place says the relation is stale instead of naming a component',
        {route, stale: stale.length, keys: stale.slice(NOTHING, SAID_STALE)},
      )
}

export const readPlaces = (input: {
  readonly hints: readonly Hint[]
  readonly also: readonly Ref[]
  readonly stamps: readonly PageStamp[]
  readonly route: string
  readonly correspondence: readonly Edge[]
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
}): Effect.Effect<readonly SourcedTarget[], DesignError, ProjectComponents> =>
  Effect.gen(function* () {
    if (input.hints.length === NOTHING && input.also.length === NOTHING) return NO_PLACES
    const files = [
      ...new Set(
        input.stamps.flatMap((stamp) => {
          const at = readSitePosition(stamp.site)
          return at === null ? [] : [at.file]
        }),
      ),
    ]
    const read = yield* Effect.forEach(files, input.openings)
    const related = input.correspondence.some((edge) => edge.kind === 'fom-com')
    const catalogue = related ? yield* (yield* ProjectComponents).listed({limit: CATALOGUED}) : null
    const places = readSourcePlaces({
      hints: input.hints,
      also: input.also,
      stamps: input.stamps,
      openings: read.filter((file) => file !== null),
      route: input.route,
      correspondence: input.correspondence,
      components: catalogue?.components ?? NO_COMPONENTS,
    })
    yield* sayStale(places, input.route)
    return places
  })
