import type {SemanticNode} from '@conciv/protocol/simulation'
import {createWidgetDom, type WidgetDom} from '@internal/frontend-defaults/widget-dom'
import {aborted} from './pace'

const PAGE_ROLES: Readonly<Record<string, string>> = {
  heading: 'h1,h2,h3,h4,h5,h6',
  button: 'button',
  link: 'a[href]',
}

const WATCHED: MutationObserverInit = {subtree: true, childList: true, attributes: true, characterData: true}

const COMPOSER = 'Message the conciv agent'

export type Drive = {
  readonly click: (role: string, label: string, signal: AbortSignal) => Promise<void>
  readonly shown: (role: string, label: string, signal: AbortSignal) => Promise<void>
  readonly send: (text: string, signal: AbortSignal) => Promise<void>
  readonly hover: (role: string, label: string) => void
  readonly press: (role: string, label: string) => void
}

type Widget = {readonly root: ShadowRoot; readonly dom: WidgetDom}

function stopped(signal: AbortSignal): never {
  throw new Error('the playground stopped', {cause: signal.reason})
}

function painted(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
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

function pageElement(role: string, label: string): Element {
  const selector = PAGE_ROLES[role]
  const found =
    selector === undefined
      ? undefined
      : Array.from(document.querySelectorAll(selector)).find((element) => element.textContent.trim() === label)
  if (found === undefined) throw new Error(`the page shows no ${role} named ${label}`)
  return found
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

export function createDrive(widgetRoot: Promise<ShadowRoot>): Drive {
  const widget = widgetRoot.then((root): Widget => ({root, dom: createWidgetDom(root)}))
  const reach = async (signal: AbortSignal): Promise<Widget> => {
    const reached = await Promise.race([widget, aborted(signal).then(() => undefined)])
    return reached ?? stopped(signal)
  }
  const find = async (
    role: string,
    label: string,
    signal: AbortSignal,
  ): Promise<{widget: Widget; node: SemanticNode}> => {
    const reached = await reach(signal)
    const changes = watchChanges(reached.root)
    try {
      for (;;) {
        changes.reset()
        const node = matchNode(reached.dom.snapshot().nodes, role, label)
        if (node !== undefined) return {widget: reached, node}
        await changes.changed(signal)
        if (signal.aborted) stopped(signal)
      }
    } finally {
      changes.stop()
    }
  }
  const click = async (role: string, label: string, signal: AbortSignal): Promise<void> => {
    const {widget: reached, node} = await find(role, label, signal)
    const semantic =
      node.instance === undefined
        ? {id: node.id, element: node.element}
        : {id: node.id, instance: node.instance, element: node.element}
    reached.dom.click({target: node.element, x: 0, y: 0, semantic})
    await painted()
  }
  const send = async (text: string, signal: AbortSignal): Promise<void> => {
    const {widget: reached, node} = await find('textbox', COMPOSER, signal)
    reached.dom.focus(node.element)
    await painted()
    reached.dom.type(text)
    await painted()
    reached.dom.press('enter')
    await painted()
  }
  const hover = (role: string, label: string): void => {
    const element = pageElement(role, label)
    const at = pointerAt(element)
    element.dispatchEvent(pointer('pointermove', at))
    element.dispatchEvent(new MouseEvent('mousemove', at))
  }
  const press = (role: string, label: string): void => {
    const element = pageElement(role, label)
    const at = pointerAt(element)
    element.dispatchEvent(pointer('pointerdown', at))
    element.dispatchEvent(new MouseEvent('mousedown', at))
    element.dispatchEvent(pointer('pointerup', at))
    element.dispatchEvent(new MouseEvent('mouseup', at))
    element.dispatchEvent(new MouseEvent('click', at))
  }
  return {
    click,
    shown: async (role, label, signal) => {
      await find(role, label, signal)
    },
    send,
    hover,
    press,
  }
}
