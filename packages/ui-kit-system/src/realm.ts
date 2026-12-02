const ELEMENT_NODE = 1
const TEXT_NODE = 3
const DOCUMENT_NODE = 9
const DOCUMENT_FRAGMENT_NODE = 11

export function isShadowRoot(node: Node | null | undefined): node is ShadowRoot {
  return node !== undefined && node !== null && node.nodeType === DOCUMENT_FRAGMENT_NODE && 'host' in node
}

export function isDocument(node: Node | null | undefined): node is Document {
  return node !== undefined && node !== null && node.nodeType === DOCUMENT_NODE
}

export function isElement(node: Node | null | undefined): node is Element {
  return node !== undefined && node !== null && node.nodeType === ELEMENT_NODE
}

export function isText(node: Node | null | undefined): node is Text {
  return node !== undefined && node !== null && node.nodeType === TEXT_NODE
}

export function isHTMLElement(node: Node | null | undefined): node is HTMLElement {
  return node !== undefined && node !== null && node.nodeType === ELEMENT_NODE && 'style' in node
}

export function resolveView(node: Node | null | undefined): Window {
  if (isDocument(node)) return node.defaultView ?? window
  return node?.ownerDocument?.defaultView ?? window
}

export function activeElementIn(root: Node): Element | null {
  if (isDocument(root) || isShadowRoot(root)) return root.activeElement
  return null
}
