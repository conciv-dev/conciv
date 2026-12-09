import {Effect, Exit, Schedule, Scope, ScopedRef, Option} from 'effect'
import {z} from 'zod'
import {EvlogError} from 'evlog'
import {ok, PAGE_QUEUE_STOPPED, PAGE_QUEUE_STOPPED_MESSAGE, type PageResult} from './page-types.js'
import {
  PageRaisedErrorSchema,
  type CssBundle,
  type ElementCapture,
  type ElementCaptureKind,
  type PageCaptureBundle,
  type ToolCaptureMode,
  Operations,
  SHORT_MAX,
  type Action,
  type File,
  type Outcome,
  type Operation,
} from '@conciv/protocol/page'
import {type PageCommand} from './page-helpers.js'
import {causeFrom, pageErrors} from './errors/errors.js'
import {
  addRef,
  buildSnapshot,
  describeElement,
  DOM_CAP,
  insideConciv,
  isSensitiveField,
  MASKED_VALUE,
  nothingHidden,
  readHidden,
  selectDeep,
  type Hidden,
  type Refs,
} from './snapshot.js'
import {dehydrate, navigatePath} from './dehydrate.js'
import {
  cacheImport,
  makeSnapshotLoader,
  takeElementCapture,
  toCssBundle,
  type PendingCssText,
  type SnapshotLibrary,
} from './capture.js'
import {reactBridge, type Tracker} from './react.js'
import {actionable, fill, focusedElement, hover, isDisabled, press, select, setChecked} from './act.js'
import {screenshot} from './screenshot.js'
import {redactedResourceUrl, redactedUrl} from './redacted-url.js'
import type {Beat, Simulator} from './simulator.js'
import {isElement, isField, isHtml} from './elements.js'
import {insidePage, resolvePage, rootFrameLoad, type Page} from './page-root.js'
import {createEventListener} from '@solid-primitives/event-listener'
import type {BaseContext} from '@conciv/frontend-plugin-api'

type Locator = Omit<Extract<Action, {type: 'dom'}>, 'type'>

type Queued = NonNullable<PageCommand['queued']>

type Call = {
  simulator: Simulator
  tracker: Tracker
  agentId: string
  snapdom: () => Promise<typeof import('@zumer/snapdom')>
  queued?: Queued
  signal?: AbortSignal
  page: Page
  inspectable: boolean
  hidden: Hidden
  read: (locator: Locator) => Element
  target: (locator: Locator) => Element
  resolve: (locator: Locator) => Element | null
  addRef: (el: Element) => string
  resetRefs: () => void
  consoleEntries: (since?: number) => ConsoleEntry[]
}

type Answer = {value: unknown; files: File[]}

const WAIT_POLL_MS = 100

export type PageEffect = {
  readonly name: string
  readonly description: string
  set(enabled: boolean): void
  enabled(): boolean
}

const OverrideRefusal = z.object({error: z.string()})

export type PageOperations = {
  execute: (command: PageCommand, signal?: AbortSignal) => Promise<Outcome>
  dispose: () => void
}

function serialize(value: unknown): unknown {
  if (isElement(value)) return describeElement(value)
  return dehydrate(value)
}

function waitFor(
  page: Page,
  hidden: Hidden,
  selector: string,
  state: 'visible' | 'hidden',
  timeout: number,
  signal: AbortSignal | undefined,
): Promise<PageResult> {
  const reached = Effect.try({
    try: () => {
      signal?.throwIfAborted()
      const el = selectDeep(page.scope, selector, hidden)[0]
      const visible = el !== undefined && isHtml(el) && el.offsetParent !== null
      return state === 'visible' ? visible : !visible
    },
    catch: (error) => error,
  })
  return Effect.runPromise(
    reached.pipe(
      Effect.repeat({schedule: Schedule.spaced(WAIT_POLL_MS), until: (done) => done}),
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () => Effect.fail(pageErrors.WAIT_TIMED_OUT({selector, state})),
      }),
      Effect.as(ok({state})),
    ),
  )
}

function maskedValueAttribute(el: Element, attribute: string): string | null {
  if (attribute.toLowerCase() === 'value' && isSensitiveField(el)) return el.hasAttribute('value') ? MASKED_VALUE : null
  return el.getAttribute(attribute)
}

function maskedOuterHtml(root: Element): string {
  const copy = root.cloneNode(true)
  if (!isElement(copy)) return fail('dom could not copy the element')
  const sensitive = [copy, ...copy.querySelectorAll('[value]')].filter(
    (el) => el.hasAttribute('value') && isSensitiveField(el),
  )
  sensitive.forEach((el) => el.setAttribute('value', MASKED_VALUE))
  return copy.outerHTML
}

function result(value: unknown, attached: File[] = []): Answer {
  if ((JSON.stringify(value) ?? '').length > 512_000) throw pageErrors.RESULT_TOO_LARGE()
  return {value, files: attached}
}

function touching(call: Call, value: () => unknown): Answer {
  call.simulator.touchTask()
  return result(value())
}

async function touchingAsync(call: Call, value: () => Promise<unknown>): Promise<Answer> {
  call.simulator.touchTask()
  return result(await value())
}

async function acting(call: Call, input: Locator, value: () => unknown, beat: Beat = 'click'): Promise<Answer> {
  const queued = call.queued
  if (queued === undefined) {
    call.simulator.startTask(call.agentId)
    call.simulator.touchTask()
    return Effect.runPromise(
      Effect.tryPromise({try: async () => value(), catch: (error) => error}).pipe(Effect.map(result)),
    )
  }
  return Effect.runPromise(
    playQueued({input, call, queued, beat, value}).pipe(
      Effect.map(result),
      Effect.ensuring(
        Effect.sync(() => {
          if (queued.index === queued.of - 1) call.simulator.finishQueue(queued.id)
        }),
      ),
    ),
  )
}

function queueStoppedError(): EvlogError {
  return pageErrors.QUEUE_STOPPED({
    internal: {raised: {code: PAGE_QUEUE_STOPPED, message: PAGE_QUEUE_STOPPED_MESSAGE}},
  })
}

function stoppedBefore(call: Call, queued: Queued): void {
  if (call.simulator.queueStopped(queued.id)) throw queueStoppedError()
}

function stillPlaying(call: Call, queued: Queued): Effect.Effect<void, unknown> {
  return Effect.suspend(() => {
    if (call.signal?.aborted) return Effect.fail(call.signal.reason)
    return call.simulator.queueStopped(queued.id) ? Effect.fail(queueStoppedError()) : Effect.void
  })
}

function stillQueued(call: Call): void {
  call.signal?.throwIfAborted()
  if (call.queued !== undefined) stoppedBefore(call, call.queued)
}

function paceTarget(input: Locator, call: Call): Element | null {
  const element = hasLocator(input) ? call.resolve(input) : focusedElement(call.page.document)
  if (element === null || element === call.page.body || insideConciv(element)) return null
  return typeof actionable(element) === 'string' ? null : element
}

const playQueued = Effect.fnUntraced(function* (options: {
  input: Locator
  call: Call
  queued: Queued
  beat: Beat
  value: () => unknown
}) {
  const {input, call, queued, beat, value} = options
  if (call.simulator.queueStopped(queued.id)) return yield* Effect.fail(queueStoppedError())
  call.simulator.startTask(call.agentId)
  call.simulator.touchTask()
  const element = paceTarget(input, call)
  if (element !== null) yield* call.simulator.arriveAt({element, agent: call.agentId, beat})
  yield* stillPlaying(call, queued)
  return yield* call.simulator.landQueued({
    beat,
    act: Effect.tryPromise({try: async () => value(), catch: (error) => error}),
  })
})

function actionableTarget(call: Call, input: Locator): Element {
  const element = actionable(call.target(input))
  if (typeof element === 'string') badArgs(element)
  return element
}

function buildOutcome<Result extends Record<string, unknown>>(outcome: Result | string): PageResult {
  if (typeof outcome === 'string') badArgs(outcome)
  return ok(outcome)
}

async function setCheckedOn(input: Locator, call: Call, checked: boolean): Promise<PageResult> {
  const element = call.target(input)
  if (isDisabled(element)) badArgs('That element is disabled.')
  return buildOutcome(await setChecked({element, checked, agent: call.agentId, simulator: call.simulator}))
}

async function fillOn(input: Locator, call: Call, value: string): Promise<PageResult> {
  const element = actionableTarget(call, input)
  return buildOutcome(
    await fill({element, value, agent: call.agentId, halt: () => stillQueued(call), simulator: call.simulator}),
  )
}

async function selectOn(input: Locator, call: Call, value: string): Promise<PageResult> {
  const element = call.target(input)
  if (isDisabled(element)) badArgs('That element is disabled.')
  call.simulator.pointAt({element, agent: call.agentId})
  return buildOutcome(await select({element, value}))
}

type FormField = Extract<Action, {readonly type: 'fill_form'}>['fields'][number]

async function fillForm(
  fields: readonly FormField[],
  call: Call,
  signal: AbortSignal | undefined,
): Promise<PageResult> {
  for (const field of fields) {
    signal?.throwIfAborted()
    if (field.type === 'text') await fillOn(field, call, field.value)
    if (field.type === 'select') await selectOn(field, call, field.value)
    if (field.type === 'check') await setCheckedOn(field, call, field.checked)
  }
  return ok()
}

const INSERT_POS: Record<NonNullable<Extract<Action, {type: 'insert'}>['position']>, InsertPosition> = {
  before: 'beforebegin',
  after: 'afterend',
  prepend: 'afterbegin',
  append: 'beforeend',
}

function resolveRoot(call: Call, selector: string | undefined): Element | null {
  return selector ? (selectDeep(call.page.scope, selector, call.hidden)[0] ?? null) : call.page.body
}

function hasLocator(input: Locator): boolean {
  return input.ref !== undefined || input.selector !== undefined || input.name !== undefined
}

const waitForHotUpdate = watchHotUpdates(import.meta.hot)

function listEffects(effects: readonly PageEffect[], requestedEffect: string | undefined) {
  if (requestedEffect !== undefined) badArgs('action list does not take an effect name; it reports every effect')
  return {
    effects: effects.map((effect) => ({name: effect.name, description: effect.description, enabled: effect.enabled()})),
  }
}

function requireEffect(effects: readonly PageEffect[], name: string | undefined, action: string): PageEffect {
  if (name === undefined) badArgs(`action ${action} needs an effect name; action list shows what exists`)
  const effect = effects.find((candidate) => candidate.name === name)
  if (effect) return effect
  const registered = effects.map((candidate) => candidate.name).join(', ')
  const message = `no effect named "${name}"; registered: ${registered === '' ? 'none' : registered}`
  throw pageErrors.EFFECT_UNKNOWN({message, internal: {raised: {code: 'UNKNOWN_EFFECT', message}}})
}

function driveEffect(effect: PageEffect, action: string): void {
  if (action === 'report') return
  effect.set(action === 'toggle' ? !effect.enabled() : action === 'enable' || action === 'start')
}

function afterResultFlush(action: () => void): void {
  setTimeout(action, 0)
}

function evaluate(code: string, view: Page['window']): unknown {
  try {
    return new view.Function(`return (async () => (${code}\n))()`)()
  } catch (error) {
    if (!(error instanceof view.SyntaxError)) throw error
    return new view.Function(`return (async () => { ${code}\n})()`)()
  }
}

async function shot(input: {exclude?: string[]}, call: Call): Promise<Answer> {
  call.simulator.touchTask()
  const {data, ...value} = await screenshot(input, await call.snapdom(), call.page, call.inspectable)
  const file: File = {id: `file_${crypto.randomUUID()}`, name: 'screenshot.webp', mime: 'image/webp', data}
  return result(value, [file])
}

function perform(
  action: Action,
  call: Call,
  effects: readonly PageEffect[],
  signal: AbortSignal | undefined,
): Answer | Promise<Answer> {
  switch (action.type) {
    case 'route':
      return touching(call, () => {
        const url = new URL(redactedUrl(call.page.window.location.href))
        return {
          pathname: url.pathname,
          search: url.search,
          href: url.href,
          title: call.page.document.title,
          state: call.page.document.visibilityState === 'visible' ? 'visible' : 'hidden',
        }
      })
    case 'console':
      return touching(call, () => ({entries: call.consoleEntries(action.since)}))
    case 'dom':
      return touching(call, () => {
        const root = hasLocator(action) ? call.read(action) : call.page.body
        return {html: maskedOuterHtml(root).slice(0, DOM_CAP)}
      })
    case 'query':
      return touching(call, () => {
        const matches = action.selector ? selectDeep(call.page.scope, action.selector, call.hidden) : []
        return {count: matches.length, elements: matches.slice(0, 20).map(describeElement)}
      })
    case 'exists':
      return touching(call, () => {
        const matches = action.selector ? selectDeep(call.page.scope, action.selector, call.hidden) : []
        return {exists: matches.length > 0, count: matches.length}
      })
    case 'snapshot':
      return touching(call, () => {
        const root = resolveRoot(call, action.selector)
        if (!root) return {nodes: []}
        call.resetRefs()
        return {nodes: buildSnapshot(root, call.addRef, call.hidden)}
      })
    case 'screenshot':
      return shot(action, call)
    case 'hmr':
      return touchingAsync(call, () => waitForHotUpdate(action.timeout))
    case 'locate':
      return touchingAsync(call, async () => {
        const located = await reactBridge.locate(call.read(action), call.addRef)
        return located ?? fail('no React fiber: element may be outside a React tree or not hydrated yet')
      })
    case 'inspect':
      return touchingAsync(call, async () => {
        const inspected = await reactBridge.inspect(call.read(action))
        if (!inspected) fail('no React fiber for element')
        const root = {props: inspected.props, state: inspected.state, hooks: inspected.hooks}
        if (action.path) {
          const hit = navigatePath(root, action.path)
          if (!hit.found) badArgs(`path not found: ${action.path}`)
          return {component: inspected.component, path: action.path, value: dehydrate(hit.value)}
        }
        return {
          component: inspected.component,
          props: dehydrate(inspected.props),
          state: dehydrate(inspected.state),
          hooks: dehydrate(inspected.hooks),
          rect: inspected.rect,
        }
      })
    case 'override':
      return touchingAsync(call, async () => {
        const el = call.target(action)
        let value: unknown
        try {
          value = action.json === undefined ? undefined : JSON.parse(action.json)
        } catch {
          badArgs(`--json is not valid JSON: ${action.json}`)
        }
        const path = action.path ? action.path.split('.') : []
        const overridden = await reactBridge.override(el, action.target, path, value, action.hookId)
        const refusal = OverrideRefusal.safeParse(overridden)
        if (refusal.success) fail(refusal.data.error)
        return ok({target: action.target, path: action.path ?? '', ...(value === undefined ? {} : {value})})
      })
    case 'tree':
      return touchingAsync(call, async () => {
        const root = resolveRoot(call, action.selector)
        return root ? await reactBridge.tree(root, call.addRef) : badArgs('no root element')
      })
    case 'find':
      return touchingAsync(call, async () =>
        reactBridge.find(action.name, call.addRef, (el) => pageOwned(call.page, el, call.hidden) !== null),
      )
    case 'track':
      return touching(call, () => {
        const tracked = action.action ?? 'report'
        if (tracked === 'start') {
          call.tracker.start()
          return ok({tracking: true})
        }
        if (tracked === 'stop') return call.tracker.stop()
        return call.tracker.report({name: action.name})
      })
    case 'effect':
      return touching(call, () => {
        const driven = action.action ?? 'list'
        if (driven === 'list') return listEffects(effects, action.effect)
        const effect = requireEffect(effects, action.effect, driven)
        driveEffect(effect, driven)
        return {effect: effect.name, enabled: effect.enabled()}
      })
    case 'wait':
      return touchingAsync(call, () =>
        action.selector
          ? waitFor(call.page, call.hidden, action.selector, action.state ?? 'visible', action.timeout ?? 5000, signal)
          : badArgs('wait requires a selector'),
      )
    case 'reload':
      return touching(call, () => {
        afterResultFlush(() => call.page.window.location.reload())
        return ok({initiated: true})
      })
    case 'text':
      return touching(call, () => ({text: (call.read(action).textContent ?? '').slice(0, DOM_CAP)}))
    case 'value':
      return touching(call, () => {
        const el = call.read(action)
        if (!isField(el)) return {value: null}
        return {value: isSensitiveField(el) ? MASKED_VALUE : el.value}
      })
    case 'attr':
      return touching(call, () => ({value: maskedValueAttribute(call.read(action), action.attribute)}))
    case 'click':
      return acting(call, action, () => {
        call.simulator.simulateClick({element: actionableTarget(call, action), agent: call.agentId})
        return ok()
      })
    case 'hover':
      return acting(
        call,
        action,
        () => {
          const element = actionableTarget(call, action)
          call.simulator.pointAt({element, agent: call.agentId})
          hover(element)
          return ok()
        },
        'point',
      )
    case 'scroll':
      return acting(
        call,
        action,
        () => {
          call.simulator.pointAt({element: call.target(action), agent: call.agentId})
          return ok()
        },
        'point',
      )
    case 'submit':
      return touching(call, () => {
        const el = call.target(action)
        const form = el.closest('form')
        if (!form) badArgs('no form to submit')
        form.requestSubmit()
        return ok()
      })
    case 'fill':
      return acting(call, action, () => fillOn(action, call, action.value), 'input')
    case 'fill_form':
      return acting(call, {}, () => fillForm(action.fields, call, signal))
    case 'select':
      return acting(call, action, () => selectOn(action, call, action.value))
    case 'check':
      return acting(call, action, () => setCheckedOn(action, call, true))
    case 'uncheck':
      return acting(call, action, () => setCheckedOn(action, call, false))
    case 'press':
      return acting(
        call,
        action,
        () => {
          if (!hasLocator(action)) {
            press({element: focusedElement(call.page.document), key: action.key})
            return ok()
          }
          const element = actionableTarget(call, action)
          call.simulator.pointAt({element, agent: call.agentId})
          if (isHtml(element)) element.focus({preventScroll: true})
          press({element, key: action.key})
          return ok()
        },
        'input',
      )
    case 'queue':
    case 'queue_async':
      return accepted(call, action.actions.length, signal)
    case 'setattr':
      return touching(call, () => {
        call.target(action).setAttribute(action.attribute, action.value)
        return ok()
      })
    case 'removeattr':
      return touching(call, () => {
        call.target(action).removeAttribute(action.attribute)
        return ok()
      })
    case 'addclass':
      return touching(call, () => {
        call.target(action).classList.add(action.class)
        return ok()
      })
    case 'removeclass':
      return touching(call, () => {
        call.target(action).classList.remove(action.class)
        return ok()
      })
    case 'setstyle':
      return touching(call, () => {
        const el = call.target(action)
        if (!isHtml(el)) badArgs('setstyle target is not an HTMLElement')
        el.style.setProperty(action.prop, action.value)
        return ok()
      })
    case 'settext':
      return touching(call, () => {
        call.target(action).textContent = action.text
        return ok()
      })
    case 'sethtml':
      return touching(call, () => {
        call.target(action).innerHTML = action.html
        return ok()
      })
    case 'remove':
      return touching(call, () => {
        call.target(action).remove()
        return ok()
      })
    case 'insert':
      return touching(call, () => {
        call.target(action).insertAdjacentHTML(INSERT_POS[action.position ?? 'append'], action.html)
        return ok()
      })
    case 'css':
      return touching(call, () => {
        const style = call.page.document.createElement('style')
        style.setAttribute('data-vibe-css', '')
        style.textContent = action.text
        call.page.document.head.appendChild(style)
        return ok()
      })
    case 'eval':
      return touchingAsync(call, async () => {
        const evaluated: unknown = await evaluate(action.code, call.page.window)
        return {result: serialize(evaluated)}
      })
    default:
      return fail(
        'This operation was routed to a page instead of the tab manager. Report a page/plugin routing mismatch; changing tab IDs or repeating the operation will not fix it.',
      )
  }
}

function pageOwned(page: Page, el: Element | null | undefined, hidden: Hidden): Element | null {
  return el && !hidden(el) && insidePage(page, el) ? el : null
}

function locatorTarget(locator: Locator, refs: Refs, page: Page, hidden: Hidden): Element | null {
  if (locator.ref !== undefined) {
    const el = refs.map.get(locator.ref)?.deref()
    return el?.isConnected ? pageOwned(page, el, hidden) : null
  }
  if (locator.selector !== undefined) {
    return selectDeep(page.scope, locator.selector, hidden)[0] ?? null
  }
  if (locator.name !== undefined) {
    return reactBridge.elementByName(locator.name, (el) => pageOwned(page, el, hidden) !== null)
  }
  return null
}

function missingTarget(locator: Locator): never {
  if (locator.ref !== undefined) badArgs(`stale ref ${locator.ref}; re-run page snapshot`)
  if (locator.name !== undefined) badArgs(`no React component named "${locator.name}" found`)
  if (locator.selector !== undefined) badArgs(`no element for selector ${locator.selector}`)
  badArgs('no target: pass ref, selector, or name')
}

type TargetSlot = {el: Element | null}

function accepted(call: Call, of: number, signal: AbortSignal | undefined): Answer {
  const queued = call.queued
  if (queued === undefined) badArgs('page_queue plays through the engine queue only')
  call.simulator.startTask(call.agentId)
  call.simulator.touchTask()
  call.simulator.acceptQueue(queued.id, signal)
  return result({queueId: queued.id, status: 'playing', done: 0, of})
}

function callCtx(
  simulator: Simulator,
  tracker: Tracker,
  agentId: string,
  refs: Refs,
  page: Page,
  inspectable: boolean,
  consoleBuf: ConsoleEntry[],
  slot: TargetSlot,
  queued: Queued | undefined,
  signal: AbortSignal | undefined,
  snapdom: Call['snapdom'],
): Call {
  const remember = (el: Element | null): Element | null => {
    if (el !== null) slot.el = el
    return el
  }
  const hidden = readHidden(inspectable)
  const resolve = (locator: Locator): Element | null => remember(locatorTarget(locator, refs, page, hidden))
  return {
    simulator,
    tracker,
    agentId,
    snapdom,
    ...(queued === undefined ? {} : {queued}),
    ...(signal === undefined ? {} : {signal}),
    page,
    inspectable,
    hidden,
    resolve,
    read: (locator) => {
      const el = resolve(locator)
      if (!el) missingTarget(locator)
      return el
    },
    target: (locator) => {
      const el = remember(locatorTarget(locator, refs, page, insideConciv))
      if (el) return el
      if (locatorTarget(locator, refs, page, nothingHidden)) throw pageErrors.CONCIV_UI_READ_ONLY()
      return missingTarget(locator)
    },
    addRef: (el) => addRef(el, refs),
    resetRefs: () => refs.map.clear(),
    consoleEntries: (since) => consoleBuf.filter((entry) => entry.ts >= (since ?? 0)),
  }
}

function readPlainRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return null
  return Object.fromEntries(Object.entries(value))
}

type PendingBundleEntry = {kind: ElementCaptureKind; capture: ElementCapture; pendingCss: PendingCssText | null}

type CaptureCollector = {
  take: (kind: ElementCaptureKind, el: Element | null, previewed: boolean) => void
  entries: () => readonly PendingBundleEntry[]
}

function makeCaptureCollector(
  operation: string,
  page: Page,
  inspectable: boolean,
  snapshot: () => SnapshotLibrary | null,
  log: BaseContext['log'],
): CaptureCollector {
  const entries: PendingBundleEntry[] = []
  const seen = new Set<ElementCaptureKind>()
  return {
    take: (kind, el, previewed) => {
      if (el === null || seen.has(kind)) return
      try {
        const deps = {document: page.document, snapshot: previewed ? snapshot() : null, inspectable}
        const taken = takeElementCapture(el, kind, deps)
        if (taken === null) return
        seen.add(kind)
        entries.push({kind, capture: taken.capture, pendingCss: taken.pendingCss})
      } catch (error) {
        log.error({message: 'page capture failed', action: 'page', operation, kind, error})
      }
    },
    entries: () => entries,
  }
}

async function buildCaptureBundle(entries: readonly PendingBundleEntry[]): Promise<PageCaptureBundle | undefined> {
  if (entries.length === 0) return undefined
  const bundle: PageCaptureBundle = {}
  const cssBundles: CssBundle[] = []
  for (const entry of entries) {
    if (entry.pendingCss === null) {
      bundle[entry.kind] = entry.capture
      continue
    }
    const css = await toCssBundle(entry.pendingCss)
    bundle[entry.kind] = {...entry.capture, cssBundleId: css.hash}
    if (!cssBundles.some((known) => known.hash === css.hash)) cssBundles.push(css)
  }
  if (cssBundles.length > 0) bundle.cssBundles = cssBundles
  return bundle
}

async function tryBuildCaptureBundle(
  entries: readonly PendingBundleEntry[],
  operation: string,
  log: BaseContext['log'],
): Promise<PageCaptureBundle | undefined> {
  try {
    return await buildCaptureBundle(entries)
  } catch (error) {
    log.error({message: 'page capture bundle failed', action: 'page', operation, error})
    return undefined
  }
}

function capturingCall(call: Call, mode: ToolCaptureMode, captures: CaptureCollector): Call {
  if (mode === 'none') return call
  const previewed = mode === 'before-after'
  return {
    ...call,
    resolve: (locator) => {
      const el = call.resolve(locator)
      captures.take('before', el, previewed)
      return el
    },
    read: (locator) => {
      const el = call.read(locator)
      captures.take('before', el, previewed)
      return el
    },
    target: (locator) => {
      const el = call.target(locator)
      captures.take('before', el, previewed)
      return el
    },
  }
}

function captureMode(action: Action): ToolCaptureMode {
  return Operations.find((operation) => operation.name === action.type)?.capture ?? 'none'
}

function failure(error: EvlogError): Outcome {
  const code = error.code === pageErrors.INVALID_ARGS.code ? 'invalid-args' : 'handler-error'
  const message = (error.fix ? `${error.message} ${error.fix}` : error.message).slice(0, SHORT_MAX)
  const raised = PageRaisedErrorSchema.safeParse(error.internal?.raised)
  return raised.success ? {type: 'failure', code, message, raised: raised.data} : {type: 'failure', code, message}
}

type CommandSpan = {readonly toolCallId: string; readonly start: number; end: number | undefined}

const RECENT_COMMANDS = 100

type FrameConsole = {readonly document: Document | null; readonly entries: ConsoleEntry[]}

export function makePageOperations(
  effects: readonly PageEffect[],
  simulator: Simulator,
  tracker: Tracker,
  notify: (message: string) => void,
  log: BaseContext['log'],
  root: () => string | undefined,
  engines: () => readonly string[],
  inspectable: () => boolean,
): PageOperations {
  const refs: Refs = {map: new Map(), n: 0}
  const scope = Scope.makeUnsafe()
  const consoleBuf = Effect.runSync(consoleBuffer(window).pipe(Scope.provide(scope)))
  const spans: CommandSpan[] = []
  const toolCallAt = (time: number) =>
    spans.findLast((span) => span.start <= time && (span.end === undefined || time <= span.end))?.toolCallId
  Effect.runSync(
    pageCapture({log, toolCallAt, ours: (url) => !inspectable() && isConcivTraffic(url, engines())}).pipe(
      Scope.provide(scope),
    ),
  )
  const frameConsole = Effect.runSync(
    ScopedRef.make((): FrameConsole => ({document: null, entries: []})).pipe(Scope.provide(scope)),
  )
  const snapshots = makeSnapshotLoader(notify)
  const snapdom = cacheImport(() => import('@zumer/snapdom'))
  void snapshots.warm()

  const capturedConsole = Effect.fnUntraced(function* (page: Page) {
    if (page.window === window) return consoleBuf
    const held = yield* ScopedRef.get(frameConsole)
    if (held.document === page.document) return held.entries
    yield* ScopedRef.set(
      frameConsole,
      consoleBuffer(page.window).pipe(Effect.map((entries): FrameConsole => ({document: page.document, entries}))),
    )
    return (yield* ScopedRef.get(frameConsole)).entries
  })

  void Effect.runFork(resolvePage(root()).pipe(Effect.flatMap(capturedConsole), Effect.ignore))
  createEventListener(
    document,
    'load',
    (event) => void Effect.runFork(rootFrameLoad(root(), event).pipe(Effect.flatMap(capturedConsole), Effect.ignore)),
    true,
  )

  const dispatch = Effect.fnUntraced(function* (command: PageCommand, signal: AbortSignal | undefined) {
    yield* Effect.try({try: () => signal?.throwIfAborted(), catch: toPageFailure})
    const page = yield* resolvePage(root())
    const entries = yield* capturedConsole(page)
    void snapshots.warm()
    const {action} = command
    const mode = command.queued === undefined ? captureMode(action) : 'none'
    const slot: TargetSlot = {el: null}
    const shown = inspectable()
    const captures = makeCaptureCollector(action.type, page, shown, snapshots.loaded, log)
    const call = callCtx(
      simulator,
      tracker,
      command.agentId,
      refs,
      page,
      shown,
      entries,
      slot,
      command.queued,
      signal,
      () => Effect.runPromise(snapdom),
    )
    const answer = yield* Effect.tryPromise({
      try: async () => perform(action, capturingCall(call, mode, captures), effects, signal),
      catch: toPageFailure,
    })
    const record = readPlainRecord(answer.value)
    if (!record || !isJsonSerializable(record)) {
      return yield* Effect.fail(pageErrors.RESULT_NOT_SERIALIZABLE({action: action.type}))
    }
    if (mode !== 'none') captures.take('after', slot.el, true)
    const capture = yield* Effect.promise(() => tryBuildCaptureBundle(captures.entries(), action.type, log))
    const value = yield* Effect.try({try: () => z.json().parse(record), catch: toPageFailure})
    const outcome: Outcome = {
      type: 'success',
      result: capture === undefined ? {value, files: answer.files} : {value, files: answer.files, capture},
    }
    return outcome
  })

  function execute(command: PageCommand, signal?: AbortSignal): Promise<Outcome> {
    const span: CommandSpan | undefined =
      command.toolCallId === undefined
        ? undefined
        : {toolCallId: command.toolCallId, start: performance.now(), end: undefined}
    if (span !== undefined) spans.push(span)
    if (spans.length > RECENT_COMMANDS) spans.shift()
    return Effect.runPromise(
      dispatch(command, signal).pipe(
        Effect.catch((error) => Effect.succeed(failure(error))),
        Effect.catchDefect((defect) => Effect.succeed(failure(toPageFailure(defect)))),
      ),
    ).finally(() => {
      if (span !== undefined) span.end = performance.now()
    })
  }

  function dispose(): void {
    for (const effect of effects) if (effect.enabled()) effect.set(false)
    Effect.runSync(Scope.close(scope, Exit.void))
  }

  return {execute, dispose}
}

function fail(message: string): never {
  throw pageErrors.OPERATION_FAILED({message})
}

function badArgs(message: string): never {
  throw pageErrors.INVALID_ARGS({message})
}

function isSchemaRejection(error: unknown): error is Error {
  return error instanceof Error && error.name === 'ZodError' && Array.isArray(Reflect.get(error, 'issues'))
}

function toPageFailure(error: unknown): EvlogError {
  if (EvlogError.isEvlogError(error)) return error
  if (isSchemaRejection(error)) return pageErrors.INVALID_ARGS({message: error.message, cause: error})
  return pageErrors.OPERATION_FAILED({
    message: error instanceof Error ? error.message : String(error),
    ...causeFrom(error),
  })
}

function isJsonSerializable(value: unknown): boolean {
  return isStructurallySerializable(value, new Set<object>())
}

function isSerializablePrimitive(value: unknown): boolean {
  if (value === null) return true
  if (typeof value === 'string' || typeof value === 'boolean') return true
  return typeof value === 'number' && Number.isFinite(value)
}

function isStructurallySerializable(value: unknown, seen: Set<object>): boolean {
  if (value === null || typeof value !== 'object') return isSerializablePrimitive(value)
  if (seen.has(value)) return false
  const children = transmittedValues(value)
  if (!children) return false
  seen.add(value)
  const ok = children.every((child) => isStructurallySerializable(child, seen))
  seen.delete(value)
  return ok
}

function transmittedValues(value: object): unknown[] | null {
  if (Array.isArray(value)) return value
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return null
  const values: unknown[] = []
  for (const key in value) values.push(Reflect.get(value, key))
  return values
}

export type ConsoleEntry = z.output<Extract<Operation, {readonly name: 'console'}>['output']>['entries'][number]

type Push = (level: string, args: unknown[]) => string

const CONSOLE_CAP = 200

const CONSOLE_LEVELS = ['log', 'info', 'warn', 'error'] as const

const FORWARD_MARKER = /\[vite\] \(client\)|\[Server\]/

function patchConsole(
  view: Page['window'],
  level: (typeof CONSOLE_LEVELS)[number],
  push: Push,
): Effect.Effect<void, never, Scope.Scope> {
  const sink = view.console
  return Effect.acquireRelease(
    Effect.sync(() => {
      const original = sink[level].bind(sink)
      const wrapper = (...args: unknown[]) => {
        const text = push(level, args)
        if (!FORWARD_MARKER.test(text)) original(...args)
      }
      sink[level] = wrapper
      return {original, wrapper}
    }),
    ({original, wrapper}) =>
      Effect.sync(() => {
        if (sink[level] === wrapper) sink[level] = original
      }),
  )
}

function listenWindow<Type extends keyof WindowEventMap>(
  view: Page['window'],
  type: Type,
  listener: (event: WindowEventMap[Type]) => void,
): Effect.Effect<void, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => view.addEventListener(type, listener)),
    () => Effect.sync(() => view.removeEventListener(type, listener)),
  )
}

const consoleBuffer = Effect.fnUntraced(function* (view: Page['window']) {
  const buf: ConsoleEntry[] = []
  const push: Push = (level, args) => {
    const text = args.map((a) => String(a)).join(' ')
    buf.push({level, ts: Date.now(), text})
    if (buf.length > CONSOLE_CAP) buf.shift()
    return text
  }
  yield* Effect.forEach(CONSOLE_LEVELS, (level) => patchConsole(view, level, push), {discard: true})
  yield* listenWindow(view, 'error', (event) => push('uncaught', [thrownText(event.error, event.message)]))
  yield* listenWindow(view, 'unhandledrejection', (event) =>
    push('unhandled', [thrownText(event.reason, String(event.reason))]),
  )
  return buf
})

type Capture = {
  readonly log: BaseContext['log']
  readonly toolCallAt: (time: number) => string | undefined
  readonly ours: (url: URL) => boolean
}

function isConcivTraffic(url: URL, engines: readonly string[]): boolean {
  if (url.pathname.startsWith('/@conciv/')) return true
  return engines.some((engine) => {
    const base = URL.parse(engine, window.location.href)
    return base !== null && base.origin === url.origin && url.pathname.startsWith(base.pathname)
  })
}

function tagged(capture: Capture, time: number, fields: Record<string, unknown>): Record<string, unknown> {
  const toolCallId = capture.toolCallAt(time)
  return toolCallId === undefined ? fields : {...fields, toolCallId}
}

function logRequest(capture: Capture, entry: PerformanceResourceTiming): void {
  const parsed = URL.parse(entry.name)
  if (parsed === null || capture.ours(parsed)) return
  const url = redactedResourceUrl(parsed)
  const status = entry.responseStatus > 0 ? entry.responseStatus : undefined
  const fields = tagged(capture, entry.startTime, {
    action: 'page',
    kind: 'request',
    url,
    initiatorType: entry.initiatorType,
    durationMs: entry.duration,
    transferSize: entry.transferSize,
    ...(status === undefined ? {} : {status}),
  })
  capture.log[status !== undefined && status >= 400 ? 'warn' : 'info']({message: 'the page made a request', ...fields})
}

const vitalFormats = {
  unitless: new Intl.NumberFormat('en', {maximumFractionDigits: 3}),
  milliseconds: new Intl.NumberFormat('en', {style: 'unit', unit: 'millisecond', maximumFractionDigits: 0}),
}

type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB'

type VitalRating = 'good' | 'needs-improvement' | 'poor'

type Vital = {
  readonly name: VitalName
  readonly value: number
  readonly rating: VitalRating
  readonly navigationType: string
}

const vitalThresholds: Readonly<Record<VitalName, readonly [number, number]>> = {
  LCP: [2500, 4000],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
  CLS: [0.1, 0.25],
  INP: [200, 500],
}

const CLS_SESSION_GAP_MS = 1000

const CLS_SESSION_SPAN_MS = 5000

const INP_DURATION_THRESHOLD_MS = 40

const LayoutShiftSchema = z.object({value: z.number(), hadRecentInput: z.boolean(), startTime: z.number()})

function vitalRating(name: VitalName, value: number): VitalRating {
  const [good, poor] = vitalThresholds[name]
  if (value > poor) return 'poor'
  return value > good ? 'needs-improvement' : 'good'
}

function navigationType(): string {
  const [entry] = performance.getEntriesByType('navigation')
  return entry instanceof PerformanceNavigationTiming ? entry.type.replaceAll('_', '-') : 'navigate'
}

function logVital(capture: Capture, vital: Vital): void {
  const format = vital.name === 'CLS' ? vitalFormats.unitless : vitalFormats.milliseconds
  const fields = tagged(capture, performance.now(), {
    action: 'page',
    kind: 'vital',
    name: vital.name,
    value: vital.value,
    rating: vital.rating,
    navigationType: vital.navigationType,
    url: redactedUrl(window.location.href),
  })
  capture.log[vital.rating === 'poor' ? 'warn' : 'info']({
    message: 'the page measured a web vital',
    ...fields,
    formatted: format.format(vital.value),
  })
}

function vitalReporter(capture: Capture, name: VitalName): (value: number) => void {
  const reported: {value: number | undefined} = {value: undefined}
  const navigation = navigationType()
  return (value) => {
    if (value === reported.value) return
    reported.value = value
    logVital(capture, {name, value, rating: vitalRating(name, value), navigationType: navigation})
  }
}

function observed(
  init: PerformanceObserverInit & {readonly type: string},
  read: (entries: PerformanceEntryList) => void,
) {
  if (!PerformanceObserver.supportedEntryTypes.includes(init.type)) return Effect.void
  return Effect.asVoid(
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new PerformanceObserver((list) => read(list.getEntries()))
        observer.observe(init)
        return observer
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  )
}

function layoutShiftWindows(report: (value: number) => void): (entries: PerformanceEntryList) => void {
  const session = {value: 0, first: 0, last: 0, largest: 0, open: false}
  return (entries) => {
    entries.forEach((entry) => {
      const shift = LayoutShiftSchema.safeParse(entry).data
      if (shift === undefined || shift.hadRecentInput) return
      const joins =
        session.open &&
        shift.startTime - session.last < CLS_SESSION_GAP_MS &&
        shift.startTime - session.first < CLS_SESSION_SPAN_MS
      session.value = joins ? session.value + shift.value : shift.value
      session.first = joins ? session.first : shift.startTime
      session.last = shift.startTime
      session.open = true
      session.largest = Math.max(session.largest, session.value)
    })
    if (session.open) report(session.largest)
  }
}

function worstInteraction(report: (value: number) => void): (entries: PerformanceEntryList) => void {
  const worst = {duration: 0}
  return (entries) => {
    entries.forEach((entry) => {
      if (entry instanceof PerformanceEventTiming && entry.interactionId > 0)
        worst.duration = Math.max(worst.duration, entry.duration)
    })
    if (worst.duration > 0) report(worst.duration)
  }
}

const pageVitals = Effect.fnUntraced(function* (capture: Capture) {
  const reportLcp = vitalReporter(capture, 'LCP')
  yield* observed({type: 'largest-contentful-paint', buffered: true}, (entries) => {
    const last = entries.at(-1)
    if (last !== undefined) reportLcp(last.startTime)
  })
  const reportFcp = vitalReporter(capture, 'FCP')
  yield* observed({type: 'paint', buffered: true}, (entries) =>
    entries.forEach((entry) => {
      if (entry.name === 'first-contentful-paint') reportFcp(entry.startTime)
    }),
  )
  const reportTtfb = vitalReporter(capture, 'TTFB')
  yield* observed({type: 'navigation', buffered: true}, (entries) =>
    entries.forEach((entry) => {
      if (entry instanceof PerformanceNavigationTiming) reportTtfb(entry.responseStart)
    }),
  )
  yield* observed({type: 'layout-shift', buffered: true}, layoutShiftWindows(vitalReporter(capture, 'CLS')))
  const events: PerformanceObserverInit & {readonly type: string; readonly durationThreshold: number} = {
    type: 'event',
    buffered: true,
    durationThreshold: INP_DURATION_THRESHOLD_MS,
  }
  yield* observed(events, worstInteraction(vitalReporter(capture, 'INP')))
})

const pageCapture = Effect.fnUntraced(function* (capture: Capture) {
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new PerformanceObserver((list) =>
        list.getEntries().forEach((entry) => {
          if (entry instanceof PerformanceResourceTiming) logRequest(capture, entry)
        }),
      )
      observer.observe({type: 'resource', buffered: true})
      return observer
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  )
  yield* pageVitals(capture)
})

function thrownText(thrown: unknown, fallback: string): string {
  if (!(thrown instanceof Error) || thrown.stack === undefined || thrown.stack === '') return fallback
  const message = String(thrown)
  return thrown.stack.startsWith(message) ? thrown.stack : `${message}\n${thrown.stack}`
}

type HotUpdateWait = z.output<Extract<Operation, {readonly name: 'hmr'}>['output']>

type HotEvent = 'vite:beforeUpdate' | 'vite:afterUpdate' | 'vite:error'

export type HotSurface = {on: (event: HotEvent, listener: (payload: unknown) => void) => void}

type Settled = {at: number; error: string | null}

const ErrorPayloadSchema = z.object({err: z.object({message: z.string()})})

const SETTLED = 'settled'

const RECENT_SETTLE_MS = 1000

const nextFrame: Effect.Effect<void> = Effect.callback((resume) => {
  const frame = requestAnimationFrame(() => resume(Effect.void))
  return Effect.sync(() => cancelAnimationFrame(frame))
})

function nextSettle(settled: EventTarget): Effect.Effect<void> {
  return Effect.callback((resume, signal) => {
    settled.addEventListener(SETTLED, () => resume(Effect.void), {once: true, signal})
  })
}

function outcome(last: Settled, waitedMs: number): HotUpdateWait {
  return {supported: true, applied: last.error === null, waitedMs, error: last.error}
}

function watchHotUpdates(hot: HotSurface | undefined): (timeoutMs: number) => Promise<HotUpdateWait> {
  if (hot === undefined) return async () => ({supported: false, applied: false, waitedMs: 0, error: null})
  const state: {last: Settled | null} = {last: null}
  const settled = new EventTarget()
  const settle = (error: string | null): void => {
    state.last = {at: performance.now(), error}
    settled.dispatchEvent(new Event(SETTLED))
  }
  hot.on('vite:beforeUpdate', () => {
    state.last = null
  })
  hot.on('vite:afterUpdate', () => settle(null))
  hot.on('vite:error', (payload) => {
    const parsed = ErrorPayloadSchema.safeParse(payload)
    settle(parsed.success ? parsed.data.err.message : 'the hot update failed')
  })
  const wait = Effect.fnUntraced(function* (timeoutMs: number) {
    const startedAt = performance.now()
    const recent = state.last
    if (recent !== null && startedAt - recent.at <= RECENT_SETTLE_MS) return outcome(recent, 0)
    const landed = yield* nextSettle(settled).pipe(Effect.timeoutOption(timeoutMs))
    const last = state.last
    if (Option.isNone(landed) || last === null) {
      const waitedMs = Math.round(performance.now() - startedAt)
      return {supported: true, applied: false, waitedMs, error: `the hot update did not land within ${timeoutMs}ms`}
    }
    if (last.error === null) {
      yield* nextFrame.pipe(Effect.timeoutOption(Math.max(timeoutMs - (performance.now() - startedAt), 0)))
    }
    return outcome(last, Math.round(performance.now() - startedAt))
  })
  return (timeoutMs) => Effect.runPromise(wait(timeoutMs))
}
