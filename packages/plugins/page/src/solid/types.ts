import type {SolidComponentInfo, SolidLocateResult} from '@conciv/frontend-plugin-api/page'
import type {InspectResult, TreeResult} from '../page-introspect-types.js'
import type {RefAdder} from '../snapshot.js'

export type {SolidComponentInfo, SolidLocateResult}

export type SolidHost = {readonly url: string}

export type SolidDetection =
  | {readonly kind: 'host'; readonly host: SolidHost; readonly alternates: readonly SolidHost[]}
  | {readonly kind: 'no-solid'}

export type SolidTreeResult = TreeResult & {reason?: string}

export type SolidOverrideTarget = 'props' | 'state' | 'hooks' | 'context'

export type SolidOverrideResult = {ok: true} | {error: string}

export type SolidFindResult = {matches: {ref: string; component: string}[]; total: number}

export interface SolidIntrospector {
  tree(root: Element, addRef: RefAdder): Promise<SolidTreeResult>
  locate(el: Element, addRef: RefAdder): Promise<SolidLocateResult | null>
  inspect(el: Element): Promise<InspectResult | null>
  override(
    el: Element,
    target: SolidOverrideTarget,
    path: (string | number)[],
    value: unknown,
    hookId?: number,
  ): Promise<SolidOverrideResult>
  find(name: string, addRef: RefAdder, accepts: (el: Element) => boolean): SolidFindResult
  describe(host: Element): SolidComponentInfo
  elementByName(name: string, accepts: (el: Element) => boolean): Element | null
  reading(): SolidIntrospector
}
