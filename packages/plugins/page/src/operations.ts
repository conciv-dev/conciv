import {z} from 'zod'
import {EvlogError} from 'evlog'
import {delay} from 'es-toolkit'
import type {Tracker} from './react.js'
import {screenshot} from './screenshot.js'
import {errorMessage} from '@conciv/errors'
import {type PageCommand} from './page-helpers.js'
import type {Beat, Simulator} from './simulator.js'
import {from, observable, onCleanup} from 'solid-js'
import {dehydrate, navigatePath} from './dehydrate.js'
import {causeFrom, pageErrors} from './errors/errors.js'
import {isElement, isField, isHtml} from './elements.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {redactedResourceUrl, redactedUrl} from './redacted-url.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {insidePage, type Page, requirePage, resolvePage, rootFrameLoad} from './page-root.js'
import {oneReading, type PageFramework, type PageIntrospector, REACT_PAGE} from './framework.js'
import {ok, PAGE_QUEUE_STOPPED, PAGE_QUEUE_STOPPED_MESSAGE, type PageResult} from './page-types.js'
import {actionable, fill, focusedElement, hover, isDisabled, press, select, setChecked} from './act.js'
import {
  makeSnapshotLoader,
  memoizeImport,
  type PendingCssText,
  type SnapshotLibrary,
  takeElementCapture,
  toCssBundle,
} from './capture.js'
import {
  addRef,
  buildSnapshot,
  describeElement,
  DOM_CAP,
  type Hidden,
  insideConciv,
  isSensitiveField,
  MASKED_VALUE,
  nothingHidden,
  readHidden,
  type Refs,
  selectDeep,
} from './snapshot.js'
import {
  type Action,
  type CssBundle,
  type ElementCapture,
  type ElementCaptureKind,
  type File,
  type Operation,
  Operations,
  type Outcome,
  type PageCaptureBundle,
  PageRaisedErrorSchema,
  SHORT_MAX,
  type ToolCaptureMode,
} from '@conciv/protocol/page'

type Locator = Omit<Extract<Action, {type: 'dom'}>, 'type'>

type Queued = NonNullable<PageCommand['queued']>

type Reading = {
  simulator: Simulator
  tracker: Tracker
  agentId: string
  snapdom: () => Promise<typeof import('@zumer/snapdom')>
  queued?: Queued
  signal: AbortSignal
  waitForHotUpdate: HotWait
  page: Page
  framework: PageFramework
  inspectable: boolean
}

type Call = Reading & {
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

const NO_OWNER: Record<PageFramework['kind'], string> = {
  react: 'no React fiber: element may be outside a React tree or not hydrated yet',
  solid: 'no Solid owner: the element may be outside a Solid tree, or nothing has updated since conciv attached',
}

const NO_COMPONENT: Record<PageFramework['kind'], string> = {
  react: 'no React fiber for element',
  solid: 'no Solid owner for element',
}

const NAMED_BY: Record<PageFramework['kind'], string> = {react: 'React', solid: 'Solid'}

const readingPage = async (introspect: PageIntrospector): Promise<PageFramework> => (await introspect()) ?? REACT_PAGE

export type PageOperations = {
  execute: (command: PageCommand, signal: AbortSignal) => Promise<Outcome>
}

function serialize(value: unknown): unknown {
  if (isElement(value)) return describeElement(value)
  return dehydrate(value)
}

async function waitFor(call: Call, action: Extract<Action, {type: 'wait'}>): Promise<PageResult> {
  const {selector, state = 'visible', timeout = 5000} = action
  if (!selector) badArgs('wait requires a selector')
  const deadline = performance.now() + timeout
  do {
    call.signal.throwIfAborted()
    const el = selectDeep(call.page.scope, selector, call.hidden)[0]
    const visible = el !== undefined && isHtml(el) && el.offsetParent !== null
    if (visible === (state === 'visible')) return ok({state})
    const remaining = deadline - performance.now()
    if (remaining <= 0) break
    await delay(Math.min(WAIT_POLL_MS, remaining), {signal: call.signal})
  } while (performance.now() < deadline)
  throw pageErrors.WAIT_TIMED_OUT({selector, state})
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
  const {simulator, queued, agentId, signal} = call
  stillQueued(call)
  simulator.startTask(agentId)
  simulator.touchTask()
  if (!queued) return result(await value())
  const element = paceTarget(input, call)
  if (element) await simulator.arriveAt({element, agent: agentId, beat, signal})
  stillQueued(call)
  return result(await simulator.landQueued({beat, act: value, signal}))
}

function queueStoppedError(): EvlogError {
  return pageErrors.QUEUE_STOPPED({
    internal: {raised: {code: PAGE_QUEUE_STOPPED, message: PAGE_QUEUE_STOPPED_MESSAGE}},
  })
}

function stillQueued(call: Call): void {
  call.signal.throwIfAborted()
  if (call.queued && call.simulator.queueStopped(call.queued.id)) throw queueStoppedError()
}

function paceTarget(input: Locator, call: Call): Element | null {
  const element = hasLocator(input) ? call.resolve(input) : focusedElement(call.page.document)
  if (element === null || element === call.page.body || insideConciv(element)) return null
  return typeof actionable(element) === 'string' ? null : element
}

function actionableTarget(call: Call, input: Locator): Element {
  const element = actionable(call.target(input))
  if (typeof element === 'string') badArgs(element)
  return element
}

function buildOutcome<Result extends Record<string, unknown>>(built: Result | string): PageResult {
  if (typeof built === 'string') badArgs(built)
  return ok(built)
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

async function fillForm(fields: readonly FormField[], call: Call): Promise<PageResult> {
  for (const field of fields) {
    stillQueued(call)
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

function afterResultFlush(signal: AbortSignal, action: () => void): void {
  const timer = setTimeout(() => {
    signal.removeEventListener('abort', cancel)
    action()
  }, 0)
  const cancel = () => clearTimeout(timer)
  signal.addEventListener('abort', cancel, {once: true})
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

function perform(action: Action, call: Call, effects: readonly PageEffect[]): Answer | Promise<Answer> {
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
      return touchingAsync(call, () => call.waitForHotUpdate(action.timeout, call.signal))
    case 'locate':
      return touchingAsync(call, async () => {
        const {kind, introspector} = call.framework
        const located = await introspector.locate(call.read(action), call.addRef)
        return located ?? fail(NO_OWNER[kind])
      })
    case 'inspect':
      return touchingAsync(call, async () => {
        const {kind, introspector} = call.framework
        const inspected = await introspector.inspect(call.read(action))
        if (!inspected) fail(NO_COMPONENT[kind])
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
        const {introspector} = call.framework
        const overridden = await introspector.override(el, action.target, path, value, action.hookId)
        const refusal = OverrideRefusal.safeParse(overridden)
        if (refusal.success) fail(refusal.data.error)
        return ok({target: action.target, path: action.path ?? '', ...(value === undefined ? {} : {value})})
      })
    case 'tree':
      return touchingAsync(call, async () => {
        const root = resolveRoot(call, action.selector)
        if (!root) return badArgs('no root element')
        const {introspector} = call.framework
        return await introspector.tree(root, call.addRef)
      })
    case 'find':
      return touchingAsync(call, async () => {
        const {introspector} = call.framework
        return introspector.find(action.name, call.addRef, (el) => pageOwned(call.page, el, call.hidden) !== null)
      })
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
      return touchingAsync(call, () => waitFor(call, action))
    case 'reload':
      return touching(call, () => {
        afterResultFlush(call.signal, () => call.page.window.location.reload())
        return ok({initiated: true})
      })
    case 'text':
      return touching(call, () => {
        const root = hasLocator(action) ? call.read(action) : call.page.body
        return {text: (root.textContent ?? '').slice(0, DOM_CAP)}
      })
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
      return acting(call, {}, () => fillForm(action.fields, call))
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
      return accepted(call, action.actions.length)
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

function locatorTarget(
  locator: Locator,
  refs: Refs,
  page: Page,
  hidden: Hidden,
  framework: PageFramework,
): Element | null {
  if (locator.ref !== undefined) {
    const el = refs.map.get(locator.ref)?.deref()
    return el?.isConnected ? pageOwned(page, el, hidden) : null
  }
  if (locator.selector !== undefined) {
    return selectDeep(page.scope, locator.selector, hidden)[0] ?? null
  }
  if (locator.name !== undefined) {
    return framework.introspector.elementByName(locator.name, (el) => pageOwned(page, el, hidden) !== null)
  }
  return null
}

function missingTarget(locator: Locator, framework: PageFramework): never {
  if (locator.ref !== undefined) badArgs(`stale ref ${locator.ref}; re-run page snapshot`)
  if (locator.name !== undefined) badArgs(`no ${NAMED_BY[framework.kind]} component named "${locator.name}" found`)
  if (locator.selector !== undefined) badArgs(`no element for selector ${locator.selector}`)
  badArgs('no target: pass ref, selector, or name')
}

type TargetSlot = {el: Element | null}

function accepted(call: Call, of: number): Answer {
  const queued = call.queued
  if (queued === undefined) badArgs('page_queue plays through the engine queue only')
  call.simulator.startTask(call.agentId)
  call.simulator.touchTask()
  call.simulator.acceptQueue(queued.id, call.signal)
  return result({queueId: queued.id, status: 'playing', done: 0, of})
}

function callCtx(
  reading: Reading,
  {refs, consoleBuf, slot}: {refs: Refs; consoleBuf: ConsoleEntry[]; slot: TargetSlot},
): Call {
  const {page, framework, inspectable} = reading
  const remember = (el: Element | null): Element | null => {
    if (el !== null) slot.el = el
    return el
  }
  const hidden = readHidden(inspectable)
  const resolve = (locator: Locator): Element | null => remember(locatorTarget(locator, refs, page, hidden, framework))
  return {
    ...reading,
    hidden,
    resolve,
    read: (locator) => {
      const el = resolve(locator)
      if (!el) missingTarget(locator, framework)
      return el
    },
    target: (locator) => {
      const el = remember(locatorTarget(locator, refs, page, insideConciv, framework))
      if (el) return el
      if (locatorTarget(locator, refs, page, nothingHidden, framework)) throw pageErrors.CONCIV_UI_READ_ONLY()
      return missingTarget(locator, framework)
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

type FrameConsole = {document: Document; entries: ConsoleEntry[]; dispose: () => void}

function captureConsoles(root: () => string | undefined, log: BaseContext['log']) {
  const host = consoleBuffer(window)
  onCleanup(host.dispose)
  let frame: FrameConsole | undefined
  const capturedConsole = (page: Page) => {
    if (page.window === window) return host.entries
    if (frame?.document === page.document) return frame.entries
    frame?.dispose()
    frame = undefined
    frame = {document: page.document, ...consoleBuffer(page.window)}
    return frame.entries
  }

  const follow = (event?: Event) => {
    try {
      const page = event ? rootFrameLoad(root(), event) : resolvePage(root())
      if (page) capturedConsole(page)
    } catch (cause) {
      log.warn({message: 'page console capture could not attach', action: 'page', cause})
    }
  }
  follow()
  makeEventListener(document, 'load', follow, true)
  onCleanup(() => frame?.dispose())
  return capturedConsole
}

export function makePageOperations(
  ctx: Pick<BaseContext, 'log' | 'signal'>,
  options: {
    effects: readonly PageEffect[]
    simulator: Simulator
    tracker: Tracker
    notify: (message: string) => void
    root: () => string | undefined
    engines: () => readonly string[]
    inspectable: () => boolean
    introspect: PageIntrospector
  },
): PageOperations {
  const {log} = ctx
  const {effects, simulator, tracker, notify, root, engines, inspectable, introspect} = options
  const refs: Refs = {map: new Map(), n: 0}
  const capturedConsole = captureConsoles(root, log)
  const spans: CommandSpan[] = []
  const toolCallAt = (time: number) =>
    spans.findLast((span) => span.start <= time && (span.end === undefined || time <= span.end))?.toolCallId
  pageCapture({log, toolCallAt, ours: (url) => !inspectable() && isConcivTraffic(url, engines())})
  const waitForHotUpdate = watchHotUpdates(import.meta.hot)
  const snapshots = makeSnapshotLoader(notify, ctx)
  const snapdom = memoizeImport(() => import('@zumer/snapdom'))
  void snapshots.warm()
  onCleanup(() => {
    for (const effect of effects) if (effect.enabled()) effect.set(false)
  })

  const dispatch = async (command: PageCommand, signal: AbortSignal): Promise<Outcome> => {
    signal.throwIfAborted()
    const page = requirePage(root())
    const entries = capturedConsole(page)
    void snapshots.warm()
    const {action, queued} = command
    const mode = queued === undefined ? captureMode(action) : 'none'
    const slot: TargetSlot = {el: null}
    const shown = inspectable()
    const captures = makeCaptureCollector(action.type, page, shown, snapshots.loaded, log)
    const framework = oneReading(await readingPage(introspect))
    const call = callCtx(
      {
        simulator,
        tracker,
        agentId: command.agentId,
        page,
        inspectable: shown,
        queued,
        signal,
        waitForHotUpdate,
        snapdom,
        framework,
      },
      {refs, consoleBuf: entries, slot},
    )
    let answer: Answer
    try {
      signal.throwIfAborted()
      answer = await perform(action, capturingCall(call, mode, captures), effects)
    } finally {
      if (queued && queued.index === queued.of - 1) simulator.finishQueue(queued.id)
    }
    signal.throwIfAborted()
    const record = readPlainRecord(answer.value)
    if (!record || !isJsonSerializable(record)) {
      throw pageErrors.RESULT_NOT_SERIALIZABLE({action: action.type})
    }
    if (mode !== 'none') captures.take('after', slot.el, true)
    const capture = await tryBuildCaptureBundle(captures.entries(), action.type, log)
    const value = z.json().parse(record)
    return {
      type: 'success',
      result: capture === undefined ? {value, files: answer.files} : {value, files: answer.files, capture},
    }
  }

  async function execute(command: PageCommand, signal: AbortSignal): Promise<Outcome> {
    const span: CommandSpan | undefined =
      command.toolCallId === undefined
        ? undefined
        : {toolCallId: command.toolCallId, start: performance.now(), end: undefined}
    if (span !== undefined) spans.push(span)
    if (spans.length > RECENT_COMMANDS) spans.shift()
    try {
      return await dispatch(command, signal)
    } catch (cause) {
      signal.throwIfAborted()
      return failure(toPageFailure(cause))
    } finally {
      if (span) span.end = performance.now()
    }
  }

  return {execute}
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
    message: errorMessage(error),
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
  const serializable = children.every((child) => isStructurallySerializable(child, seen))
  seen.delete(value)
  return serializable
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

function consoleBuffer(view: Page['window']): {entries: ConsoleEntry[]; dispose: () => void} {
  const buf: ConsoleEntry[] = []
  const undo: (() => void)[] = []
  const push: Push = (level, args) => {
    const text = args.map((a) => String(a)).join(' ')
    buf.push({level, ts: Date.now(), text})
    if (buf.length > CONSOLE_CAP) buf.shift()
    return text
  }
  const release = () => {
    for (const step of undo.toReversed()) step()
    undo.length = 0
  }
  const sink = view.console
  try {
    for (const level of CONSOLE_LEVELS) {
      const original = sink[level]
      const wrapper = (...args: unknown[]) => {
        const text = push(level, args)
        if (!FORWARD_MARKER.test(text)) original.apply(sink, args)
      }
      sink[level] = wrapper
      undo.push(() => {
        if (sink[level] === wrapper) sink[level] = original
      })
    }
    const onThrown = (event: ErrorEvent) => push('uncaught', [thrownText(event.error, event.message)])
    const onRejected = (event: PromiseRejectionEvent) =>
      push('unhandled', [thrownText(event.reason, String(event.reason))])
    view.addEventListener('error', onThrown)
    view.addEventListener('unhandledrejection', onRejected)
    undo.push(() => view.removeEventListener('error', onThrown))
    undo.push(() => view.removeEventListener('unhandledrejection', onRejected))
  } catch (cause) {
    release()
    throw cause
  }
  return {entries: buf, dispose: release}
}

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

function pageCapture(capture: Capture): void {
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (entry instanceof PerformanceResourceTiming) logRequest(capture, entry)
  })
  observer.observe({type: 'resource', buffered: true})
  onCleanup(() => observer.disconnect())
}

function thrownText(thrown: unknown, fallback: string): string {
  if (!(thrown instanceof Error) || thrown.stack === undefined || thrown.stack === '') return fallback
  const message = String(thrown)
  return thrown.stack.startsWith(message) ? thrown.stack : `${message}\n${thrown.stack}`
}

type HotUpdateWait = z.output<Extract<Operation, {readonly name: 'hmr'}>['output']>

type HotWait = (timeoutMs: number, signal: AbortSignal) => Promise<HotUpdateWait>

type Settled = {at: number; error: string | null}

const ErrorPayloadSchema = z.object({err: z.object({message: z.string()})})

const RECENT_SETTLE_MS = 1000

function outcome(last: Settled, waitedMs: number): HotUpdateWait {
  return {supported: true, applied: last.error === null, waitedMs, error: last.error}
}

async function untilDeadline(signal: AbortSignal, start: (done: () => void) => () => void) {
  if (signal.aborted) return
  const {promise, resolve} = Promise.withResolvers<void>()
  const done = () => resolve()
  const stop = start(done)
  signal.addEventListener('abort', done, {once: true})
  try {
    await promise
  } finally {
    signal.removeEventListener('abort', done)
    stop()
  }
}

function watchHotUpdates(hot: ImportMeta['hot']): HotWait {
  if (!hot) return async () => ({supported: false, applied: false, waitedMs: 0, error: null})
  const last = from<Settled | null>((publish) => {
    const before = () => publish(null)
    const after = () => publish({at: performance.now(), error: null})
    const failed = (payload: unknown) => {
      const parsed = ErrorPayloadSchema.safeParse(payload)
      publish({at: performance.now(), error: parsed.success ? parsed.data.err.message : 'the hot update failed'})
    }
    hot.on('vite:beforeUpdate', before)
    hot.on('vite:afterUpdate', after)
    hot.on('vite:error', failed)
    return () => {
      hot.off('vite:beforeUpdate', before)
      hot.off('vite:afterUpdate', after)
      hot.off('vite:error', failed)
    }
  }, null)
  const updates = observable(last)
  return async (timeoutMs, signal) => {
    const startedAt = performance.now()
    const recent = last()
    if (recent && startedAt - recent.at <= RECENT_SETTLE_MS) return outcome(recent, 0)
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    await untilDeadline(
      deadline,
      (done) =>
        updates.subscribe((update) => {
          if (update && update !== recent) done()
        }).unsubscribe,
    )
    signal.throwIfAborted()
    const landed = last()
    if (deadline.aborted || !landed) {
      const waitedMs = Math.round(performance.now() - startedAt)
      return {supported: true, applied: false, waitedMs, error: `the hot update did not land within ${timeoutMs}ms`}
    }
    if (landed.error === null) {
      await untilDeadline(deadline, (done) => {
        const frame = requestAnimationFrame(done)
        return () => cancelAnimationFrame(frame)
      })
      signal.throwIfAborted()
    }
    return outcome(landed, Math.round(performance.now() - startedAt))
  }
}
