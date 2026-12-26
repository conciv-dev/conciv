import type {RawFrame, SourceLoc} from '@conciv/protocol'
import type {SnapdomPlugin} from '@zumer/snapdom'
import {Contract, Registry, type Json} from './core.js'
import type {Grab, GrabFrame} from './grab.js'

export type {RawFrame, SourceLoc}

export type Owner = {component: string; ref: string}

export type LocateResult = {
  component: string | null
  stack: string[]
  frames: RawFrame[]
  owners: Owner[]

  source?: SourceLoc
}

export type PageToastTone = 'info' | 'success' | 'error'

export interface PageCapture {
  readonly exclude: string
  readonly plugins: readonly SnapdomPlugin[]
}

export interface Page {
  symbolicate(input: {readonly frames: readonly GrabFrame[]}): Promise<SourceLoc | null>
  toast(message: string, tone?: PageToastTone): void
  readonly capture: PageCapture
  pick(): Promise<Grab | null>
}

export const Page = Contract.define<Page, 'conciv.page'>('conciv.page')

export interface PageOperation {
  readonly name: string
  run(input: Json, signal: AbortSignal): Promise<Json>
}

export const PageOperation = Registry.define<PageOperation>('page.operation')

export interface BrowserTabUrl {
  readonly redact: (href: string) => string
}

export const BrowserTabUrl = Registry.define<BrowserTabUrl>('browser-tab.url')

export type DehydrateOptions = {
  maxDepth?: number
  maxItems?: number
  stringCap?: number
  maxNodes?: number

  redact?: RegExp | null
}

export interface ReactFiber {
  readonly memoizedProps?: unknown
  readonly child?: ReactFiber | null
  readonly sibling?: ReactFiber | null
}

export interface ReactComponentInfo {
  readonly component: string
  readonly file: string | null
}

export interface ReactTree {
  /**
   * The fibers of the React roots the page has rendered. Reactive: a computation that reads it runs again when a root
   * mounts, hydrates or unmounts, and not on a commit that keeps the same roots.
   *
   * @returns Each rendered root's current fiber.
   */
  rootFibers(): readonly ReactFiber[]
  /**
   * Follows the first fiber, in the rendered roots, that `match` gives a value for. Calls `onValue` with the current
   * match result whenever a commit can have changed it, until the returned function stops it: the same value can
   * arrive more than once, and a consumer that needs distinct values compares them itself. It walks every rendered
   * root when it starts and when a root mounts or unmounts. While nothing matches, a commit costs only the fibers
   * that rendered in it. Once something matches, a commit only checks that the found fiber is still mounted and
   * still gives the same value, and walks every root once when it does not. Without React's devtools hook it walks
   * once and then never calls `onValue` again.
   *
   * @param match - Gives the value a fiber holds, or `null`.
   * @param onValue - Takes the matched value, or `null` while nothing matches.
   * @returns Stops the watch.
   */
  watch<T>(match: (fiber: ReactFiber) => T | null, onValue: (value: T | null) => void): () => void
  dehydrate(value: unknown, options?: DehydrateOptions): unknown
  describe(element: Element): ReactComponentInfo
  locate(element: Element): Promise<LocateResult | null>
  frames(element: Element): Promise<readonly RawFrame[]>
}

export const ReactTree = Contract.define<ReactTree, 'conciv.page.react'>('conciv.page.react')
