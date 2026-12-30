import {aborted, type Hold} from './pace'
import {
  type SemanticNode,
  SemanticSnapshotSchema,
  WidgetDrive,
  type WidgetOutcome,
  type WidgetRequest,
} from '@conciv/protocol/simulation'

export const COMPOSER = 'Message the conciv agent'

const DRIVE_WAIT_MS = 15000

const CALL = `rpc.${WidgetDrive.id}.call` as const

const ResultInput = WidgetDrive.methods.result.input

const PAGE_ROLES: Readonly<Record<string, string>> = {
  heading: 'h1,h2,h3,h4,h5,h6',
  button: 'button',
  link: 'a[href]',
}

const WATCHED: MutationObserverInit = {subtree: true, childList: true, attributes: true, characterData: true}

type Emit = (type: `rpc.${string}`, data: Record<string, unknown>) => void

export type Opener = {readonly role: string; readonly label: string}

export type Drive = {
  readonly answer: (input: unknown) => void
  readonly click: (role: string, label: string, signal: AbortSignal, opener?: Opener) => Promise<void>
  readonly shown: (role: string, label: string, signal: AbortSignal, opener?: Opener) => Promise<void>
  readonly send: (text: string, signal: AbortSignal) => Promise<void>
  readonly hover: (role: string, label: string, signal: AbortSignal) => Promise<void>
  readonly press: (role: string, label: string, signal: AbortSignal) => Promise<void>
}

type Wait = {
  readonly root: Node
  readonly where: string
  readonly role: string
  readonly label: string
  readonly signal: AbortSignal
}

function stopped(signal: AbortSignal): never {
  throw new Error('the playground stopped', {cause: signal.reason})
}

function pointerAt(element: Element): MouseEventInit {
  const rect = element.getBoundingClientRect()
  return {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: rect.x + rect.width / 2,
    clientY: rect.y + rect.height / 2,
    button: 0,
  }
}

function pageMatch(role: string, label: string): Element | undefined {
  const selector = PAGE_ROLES[role]
  if (selector === undefined) return undefined
  return Array.from(document.querySelectorAll(selector)).find((element) => element.textContent.trim() === label)
}

function pointer(type: string, at: MouseEventInit): PointerEvent {
  return new PointerEvent(type, {...at, pointerType: 'mouse', isPrimary: true})
}

function watchChanges(root: Node) {
  const state = {next: Promise.withResolvers<void>()}
  const observer = new MutationObserver(() => state.next.resolve())
  observer.observe(root, WATCHED)
  return {
    reset: () => {
      state.next = Promise.withResolvers<void>()
    },
    changed: (signal: AbortSignal) => Promise.race([state.next.promise, aborted(signal)]),
    stop: () => observer.disconnect(),
  }
}

function matchNode(nodes: readonly SemanticNode[], role: string, label: string): SemanticNode | undefined {
  return nodes.find((node) => node.role === role && node.label === label && node.disabled !== true)
}

function missing(wait: Wait): Error {
  return new Error(`the ${wait.where} showed no ${wait.role} named ${wait.label} within ${DRIVE_WAIT_MS}ms`)
}

async function waitFor<Found>(
  wait: Wait,
  hold: Hold,
  look: (expiry: AbortSignal) => Promise<Found | undefined>,
): Promise<Found> {
  const done = new AbortController()
  const expired = new AbortController()
  void hold.deadline(DRIVE_WAIT_MS, AbortSignal.any([wait.signal, done.signal])).then(() => expired.abort())
  const changes = watchChanges(wait.root)
  try {
    for (;;) {
      if (wait.signal.aborted) stopped(wait.signal)
      if (expired.signal.aborted) throw missing(wait)
      changes.reset()
      const found = await look(expired.signal)
      if (found !== undefined) return found
      await Promise.race([changes.changed(wait.signal), aborted(expired.signal)])
    }
  } finally {
    done.abort()
    changes.stop()
  }
}

export function createDrive(
  emit: Emit,
  root: Node,
  listening: Promise<unknown>,
  stopping: AbortSignal,
  hold: Hold,
): Drive {
  const pending = new Map<string, (outcome: WidgetOutcome) => void>()
  const ask = async (
    request: WidgetRequest,
    signal: AbortSignal,
    answering = signal,
    expiry = new AbortController().signal,
  ): Promise<unknown> => {
    await Promise.race([listening, aborted(signal)])
    if (signal.aborted) stopped(signal)
    const requestId = crypto.randomUUID()
    const answered = Promise.withResolvers<WidgetOutcome | undefined>()
    pending.set(requestId, answered.resolve)
    emit(CALL, {requestId, request})
    const outcome = await Promise.race([
      answered.promise,
      aborted(answering).then(() => undefined),
      aborted(expiry).then(() => undefined),
    ])
    pending.delete(requestId)
    if (outcome === undefined && expiry.aborted) return undefined
    if (outcome === undefined) return stopped(answering)
    if (outcome.type === 'failure') throw new Error(outcome.message)
    return outcome.value
  }
  const clickNode = (node: SemanticNode, signal: AbortSignal, expiry?: AbortSignal): Promise<unknown> => {
    const semantic =
      node.instance === undefined
        ? {id: node.id, element: node.element}
        : {id: node.id, instance: node.instance, element: node.element}
    return ask({type: 'ui.click', target: node.element, x: 0, y: 0, semantic}, signal, stopping, expiry)
  }
  const reveal = async (
    nodes: readonly SemanticNode[],
    opener: Opener | undefined,
    signal: AbortSignal,
    expiry: AbortSignal,
  ): Promise<void> => {
    if (opener === undefined) return
    const trigger = matchNode(nodes, opener.role, opener.label)
    if (trigger?.expanded !== false) return
    await clickNode(trigger, signal, expiry)
  }
  const find = (role: string, label: string, signal: AbortSignal, opener?: Opener): Promise<SemanticNode> =>
    waitFor({root, where: 'widget', role, label, signal}, hold, async (expiry) => {
      await hold.wait(signal)
      const snapshot = await ask({type: 'ui.snapshot'}, signal, signal, expiry)
      if (expiry.aborted) return undefined
      const {nodes} = SemanticSnapshotSchema.parse(snapshot)
      const found = matchNode(nodes, role, label)
      if (found !== undefined) return found
      await reveal(nodes, opener, signal, expiry)
      return undefined
    })
  const pageElement = (role: string, label: string, signal: AbortSignal): Promise<Element> =>
    waitFor({root: document, where: 'page', role, label, signal}, hold, () => Promise.resolve(pageMatch(role, label)))
  const click = async (role: string, label: string, signal: AbortSignal, opener?: Opener): Promise<void> => {
    const node = await find(role, label, signal, opener)
    await clickNode(node, signal)
  }
  const send = async (text: string, signal: AbortSignal): Promise<void> => {
    const node = await find('textbox', COMPOSER, signal)
    await ask({type: 'ui.type', text, target: node.element}, signal)
    await ask({type: 'ui.press', key: 'enter', target: node.element}, signal)
  }
  const hover = async (role: string, label: string, signal: AbortSignal): Promise<void> => {
    const element = await pageElement(role, label, signal)
    const at = pointerAt(element)
    element.dispatchEvent(pointer('pointermove', at))
    element.dispatchEvent(new MouseEvent('mousemove', at))
  }
  const press = async (role: string, label: string, signal: AbortSignal): Promise<void> => {
    const element = await pageElement(role, label, signal)
    const at = pointerAt(element)
    element.dispatchEvent(pointer('pointerdown', at))
    element.dispatchEvent(new MouseEvent('mousedown', at))
    element.dispatchEvent(pointer('pointerup', at))
    element.dispatchEvent(new MouseEvent('mouseup', at))
    element.dispatchEvent(new MouseEvent('click', at))
  }
  return {
    answer: (input) => {
      const parsed = ResultInput.parse(input)
      pending.get(parsed.requestId)?.(parsed.outcome)
    },
    click,
    shown: async (role, label, signal, opener) => {
      await find(role, label, signal, opener)
    },
    send,
    hover,
    press,
  }
}
