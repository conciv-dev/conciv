import {resolveWith} from './anchor.js'
import {isSensitiveTarget} from './guard.js'
import {parseSafeHtml} from './safe-html.js'
import type {AnchorStrategy, Op, OpHealth, OpStatus} from './types.js'

type Revert = () => void
type Position = 'before' | 'after' | 'prepend' | 'append'
type Insert = Extract<Op, {kind: 'insert'}>
type Move = Extract<Op, {kind: 'move'}>

export type Effect = {tracked: readonly Node[]; guarded: readonly Element[]; undo: Revert}

export type OpOutcome = {health: OpHealth; effect?: Effect}

type Edit = {done: true; effect: Effect} | {done: false; status: OpStatus; detail: string}

type OpContext = {doc: Document; fallbacks: boolean}

const IMPORTANT = /\s*!important\s*$/i

function report(op: Op, status: OpStatus, strategy?: AnchorStrategy, detail?: string): OpHealth {
  return {
    opId: op.id,
    status,
    ...(strategy === undefined ? {} : {strategy}),
    ...(detail === undefined ? {} : {detail}),
  }
}

function refuse(status: OpStatus, detail: string): Edit {
  return {done: false, status, detail}
}

function succeed(tracked: readonly Node[], guarded: readonly Element[], reverts: readonly Revert[]): Edit {
  return {
    done: true,
    effect: {
      tracked,
      guarded,
      undo: () => {
        for (const revert of reverts.toReversed()) revert()
      },
    },
  }
}

function inlineStyle(element: Element): CSSStyleDeclaration | undefined {
  const view = element.ownerDocument.defaultView
  if (view === null) return undefined
  return element instanceof view.HTMLElement || element instanceof view.SVGElement ? element.style : undefined
}

function setInline(style: CSSStyleDeclaration, property: string, raw: string): Revert {
  const important = IMPORTANT.test(raw)
  const previousValue = style.getPropertyValue(property)
  const previousPriority = style.getPropertyPriority(property)
  style.setProperty(property, raw.replace(IMPORTANT, ''), important ? 'important' : '')
  return () => {
    if (previousValue === '') style.removeProperty(property)
    else style.setProperty(property, previousValue, previousPriority)
  }
}

function setAttribute(element: Element, name: string, value: string): Revert {
  const previous = element.getAttribute(name)
  element.setAttribute(name, value)
  return () => {
    if (previous === null) element.removeAttribute(name)
    else element.setAttribute(name, previous)
  }
}

function addClass(element: Element, token: string): Revert {
  const had = element.classList.contains(token)
  element.classList.add(token)
  return () => {
    if (!had) element.classList.remove(token)
  }
}

function removeClass(element: Element, token: string): Revert {
  const had = element.classList.contains(token)
  element.classList.remove(token)
  return () => {
    if (had) element.classList.add(token)
  }
}

function setText(element: Element, text: string): Revert {
  const previous = Array.from(element.childNodes)
  element.textContent = text
  return () => element.replaceChildren(...previous)
}

function canPlace(anchor: Element, position: Position): boolean {
  return position === 'prepend' || position === 'append' || anchor.parentNode !== null
}

function place(anchor: Element, position: Position, nodes: Node[]): void {
  if (position === 'before') anchor.before(...nodes)
  else if (position === 'after') anchor.after(...nodes)
  else if (position === 'prepend') anchor.prepend(...nodes)
  else anchor.append(...nodes)
}

function editStyle(element: Element, reverts: (style: CSSStyleDeclaration) => Revert[]): Edit {
  const style = inlineStyle(element)
  if (style === undefined) return refuse('error', 'not-styleable')
  return succeed([element], [element], reverts(style))
}

function editInsert(context: OpContext, op: Insert, element: Element): Edit {
  const parsed = parseSafeHtml(context.doc, op.html)
  if (!parsed.ok) return refuse('error', 'unsafe-html')
  if (!canPlace(element, op.position)) return refuse('error', 'no-parent')
  place(element, op.position, parsed.nodes)
  const remove = () => {
    for (const node of parsed.nodes) node.parentNode?.removeChild(node)
  }
  return succeed([element, ...parsed.nodes], [element], [remove])
}

function restorePosition(element: Element, parent: Node, next: Node | null): Revert {
  return () => parent.insertBefore(element, next?.parentNode === parent ? next : null)
}

function editMove(context: OpContext, op: Move, element: Element): Edit {
  const destination = resolveWith(context.doc, op.to, context)
  if (destination.element === null) return refuse('missing', 'to-missing')
  const target = destination.element
  if (isSensitiveTarget(target)) return refuse('blocked', 'sensitive-target')
  const parent = element.parentNode
  if (parent === null || target === element || element.contains(target)) return refuse('error', 'invalid-move')
  if (!canPlace(target, op.position)) return refuse('error', 'no-parent')
  const revert = restorePosition(element, parent, element.nextSibling)
  place(target, op.position, [element])
  return succeed([element, target], [element, target], [revert])
}

function edit(context: OpContext, op: Op, element: Element): Edit {
  switch (op.kind) {
    case 'hide':
      return editStyle(element, (style) => [setInline(style, 'display', 'none !important')])
    case 'setStyle':
      return editStyle(element, (style) =>
        Object.entries(op.props).map(([property, value]) => setInline(style, property, value)),
      )
    case 'setText':
      return succeed([element], [element], [setText(element, op.text)])
    case 'setAttr':
      return succeed([element], [element], [setAttribute(element, op.name, op.value)])
    case 'addClass':
      return succeed([element], [element], [addClass(element, op.class)])
    case 'removeClass':
      return succeed([element], [element], [removeClass(element, op.class)])
    case 'insert':
      return editInsert(context, op, element)
    case 'move':
      return editMove(context, op, element)
    default:
      return refuse('error', 'unknown-op')
  }
}

export function isIntact(effect: Effect): boolean {
  return effect.tracked.every((node) => node.isConnected)
}

export function isBlocked(effect: Effect): boolean {
  return effect.guarded.some(isSensitiveTarget)
}

export function runOp(context: OpContext, op: Op): OpOutcome {
  const target = resolveWith(context.doc, op.target, context)
  if (target.element === null) return {health: report(op, 'missing')}
  if (isSensitiveTarget(target.element)) return {health: report(op, 'blocked', target.strategy, 'sensitive-target')}
  const result = edit(context, op, target.element)
  if (!result.done) return {health: report(op, result.status, target.strategy, result.detail)}
  return {health: report(op, target.status, target.strategy), effect: result.effect}
}

export function blockedHealth(op: Op): OpHealth {
  return report(op, 'blocked', undefined, 'sensitive-target')
}

export function missingHealth(op: Op): OpHealth {
  return report(op, 'missing')
}
