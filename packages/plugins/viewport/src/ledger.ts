export type Mutation =
  | {readonly kind: 'attribute'; readonly target: Element; readonly name: string; readonly next: string | null}
  | {
      readonly kind: 'style'
      readonly target: HTMLElement
      readonly name: string
      readonly next: string
      readonly priority?: string
    }
  | {readonly kind: 'descriptor'; readonly target: object; readonly key: string; readonly next: PropertyDescriptor}
  | {readonly kind: 'class'; readonly target: Element; readonly name: string; readonly next: boolean}
  | {readonly kind: 'node'; readonly parent: Node; readonly node: ChildNode}
  | {
      readonly kind: 'listener'
      readonly target: EventTarget
      readonly type: string
      readonly listener: EventListener
      readonly capture: boolean
    }
  | {
      readonly kind: 'watch'
      readonly observer: MutationObserver
      readonly target: Node
      readonly options: MutationObserverInit
    }
  | {readonly kind: 'measure'; readonly observer: ResizeObserver; readonly target: Element}
  | {readonly kind: 'popover'; readonly target: HTMLElement}
  | {readonly kind: 'media'; readonly list: MediaList; readonly next: string}
  | {readonly kind: 'declaration'; readonly target: CSSStyleDeclaration; readonly next: string}

type Entry =
  | {readonly kind: 'attribute'; readonly target: Element; readonly name: string; readonly previous: string | null}
  | {
      readonly kind: 'style'
      readonly target: HTMLElement
      readonly name: string
      readonly previous: string
      readonly priority: string
    }
  | {
      readonly kind: 'descriptor'
      readonly target: object
      readonly key: string
      readonly previous: PropertyDescriptor | undefined
    }
  | {readonly kind: 'class'; readonly target: Element; readonly name: string; readonly previous: boolean}
  | {readonly kind: 'node'; readonly node: ChildNode}
  | {
      readonly kind: 'listener'
      readonly target: EventTarget
      readonly type: string
      readonly listener: EventListener
      readonly capture: boolean
    }
  | {readonly kind: 'disconnect'; readonly observer: {disconnect: () => void}}
  | {readonly kind: 'popover'; readonly target: HTMLElement}
  | {readonly kind: 'media'; readonly list: MediaList; readonly previous: string}
  | {readonly kind: 'declaration'; readonly target: CSSStyleDeclaration; readonly previous: string}

export type Ledger = ReturnType<typeof openLedger>

export function openLedger() {
  const entries: Entry[] = []
  return {
    apply: (mutation: Mutation) => {
      entries.push(perform(mutation))
    },
    mark: () => entries.length,
    held: () => entries.length,
    undo: (from = 0) => {
      while (entries.length > from) {
        const entry = entries.pop()
        if (entry !== undefined) reverse(entry)
      }
    },
  }
}

function perform(mutation: Mutation): Entry {
  if (mutation.kind === 'attribute') return performAttribute(mutation)
  if (mutation.kind === 'style') return performStyle(mutation)
  if (mutation.kind === 'descriptor') return performDescriptor(mutation)
  if (mutation.kind === 'class') return performClass(mutation)
  if (mutation.kind === 'node') return performNode(mutation)
  if (mutation.kind === 'listener') return performListener(mutation)
  if (mutation.kind === 'watch') return performWatch(mutation)
  if (mutation.kind === 'measure') return performMeasure(mutation)
  if (mutation.kind === 'popover') return performPopover(mutation)
  if (mutation.kind === 'media') return performMedia(mutation)
  return performDeclaration(mutation)
}

function performAttribute(mutation: Extract<Mutation, {kind: 'attribute'}>): Entry {
  const previous = mutation.target.getAttribute(mutation.name)
  if (mutation.next === null) mutation.target.removeAttribute(mutation.name)
  else mutation.target.setAttribute(mutation.name, mutation.next)
  return {kind: 'attribute', target: mutation.target, name: mutation.name, previous}
}

function performStyle(mutation: Extract<Mutation, {kind: 'style'}>): Entry {
  const previous = mutation.target.style.getPropertyValue(mutation.name)
  const priority = mutation.target.style.getPropertyPriority(mutation.name)
  mutation.target.style.setProperty(mutation.name, mutation.next, mutation.priority)
  return {kind: 'style', target: mutation.target, name: mutation.name, previous, priority}
}

function performDescriptor(mutation: Extract<Mutation, {kind: 'descriptor'}>): Entry {
  const previous = Object.getOwnPropertyDescriptor(mutation.target, mutation.key)
  Object.defineProperty(mutation.target, mutation.key, {
    configurable: true,
    enumerable: previous?.enumerable ?? true,
    ...mutation.next,
  })
  return {kind: 'descriptor', target: mutation.target, key: mutation.key, previous}
}

function performClass(mutation: Extract<Mutation, {kind: 'class'}>): Entry {
  const previous = mutation.target.classList.contains(mutation.name)
  mutation.target.classList.toggle(mutation.name, mutation.next)
  return {kind: 'class', target: mutation.target, name: mutation.name, previous}
}

function performNode(mutation: Extract<Mutation, {kind: 'node'}>): Entry {
  mutation.parent.appendChild(mutation.node)
  return {kind: 'node', node: mutation.node}
}

function performListener(mutation: Extract<Mutation, {kind: 'listener'}>): Entry {
  mutation.target.addEventListener(mutation.type, mutation.listener, mutation.capture)
  return {
    kind: 'listener',
    target: mutation.target,
    type: mutation.type,
    listener: mutation.listener,
    capture: mutation.capture,
  }
}

function performWatch(mutation: Extract<Mutation, {kind: 'watch'}>): Entry {
  mutation.observer.observe(mutation.target, mutation.options)
  return {kind: 'disconnect', observer: mutation.observer}
}

function performMeasure(mutation: Extract<Mutation, {kind: 'measure'}>): Entry {
  mutation.observer.observe(mutation.target)
  return {kind: 'disconnect', observer: mutation.observer}
}

function performPopover(mutation: Extract<Mutation, {kind: 'popover'}>): Entry {
  mutation.target.showPopover()
  return {kind: 'popover', target: mutation.target}
}

function performMedia(mutation: Extract<Mutation, {kind: 'media'}>): Entry {
  const previous = mutation.list.mediaText
  mutation.list.mediaText = mutation.next
  return {kind: 'media', list: mutation.list, previous}
}

function performDeclaration(mutation: Extract<Mutation, {kind: 'declaration'}>): Entry {
  const previous = mutation.target.cssText
  mutation.target.cssText = mutation.next
  return {kind: 'declaration', target: mutation.target, previous}
}

function reverse(entry: Entry): void {
  if (entry.kind === 'attribute') return reverseAttribute(entry)
  if (entry.kind === 'style') return reverseStyle(entry)
  if (entry.kind === 'descriptor') return reverseDescriptor(entry)
  if (entry.kind === 'class') return reverseClass(entry)
  if (entry.kind === 'node') return entry.node.remove()
  if (entry.kind === 'listener') return entry.target.removeEventListener(entry.type, entry.listener, entry.capture)
  if (entry.kind === 'disconnect') return entry.observer.disconnect()
  if (entry.kind === 'popover') return reversePopover(entry)
  if (entry.kind === 'media') return reverseMedia(entry)
  return reverseDeclaration(entry)
}

function reverseAttribute(entry: Extract<Entry, {kind: 'attribute'}>): void {
  if (entry.previous === null) entry.target.removeAttribute(entry.name)
  else entry.target.setAttribute(entry.name, entry.previous)
}

function reverseStyle(entry: Extract<Entry, {kind: 'style'}>): void {
  if (entry.previous === '') entry.target.style.removeProperty(entry.name)
  else entry.target.style.setProperty(entry.name, entry.previous, entry.priority)
  if (entry.target.getAttribute('style') === '') entry.target.removeAttribute('style')
}

function reverseDescriptor(entry: Extract<Entry, {kind: 'descriptor'}>): void {
  if (entry.previous === undefined) Reflect.deleteProperty(entry.target, entry.key)
  else Object.defineProperty(entry.target, entry.key, entry.previous)
}

function reverseClass(entry: Extract<Entry, {kind: 'class'}>): void {
  entry.target.classList.toggle(entry.name, entry.previous)
  if (entry.target.getAttribute('class') === '') entry.target.removeAttribute('class')
}

function reversePopover(entry: Extract<Entry, {kind: 'popover'}>): void {
  if (entry.target.isConnected && entry.target.matches(':popover-open')) entry.target.hidePopover()
}

function reverseMedia(entry: Extract<Entry, {kind: 'media'}>): void {
  entry.list.mediaText = entry.previous
}

function reverseDeclaration(entry: Extract<Entry, {kind: 'declaration'}>): void {
  entry.target.cssText = entry.previous
}
