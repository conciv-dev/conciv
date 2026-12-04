const XHTML = 'http://www.w3.org/1999/xhtml'

export function isElement(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && 'nodeType' in value && value.nodeType === Node.ELEMENT_NODE
}

export function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node
}

export function isHtml(element: Element): element is HTMLElement {
  return element.namespaceURI === XHTML
}

export function isInput(element: Element): element is HTMLInputElement {
  return element.localName === 'input'
}

export function isLabel(element: Element): element is HTMLLabelElement {
  return element.localName === 'label'
}

export function isTextArea(element: Element): element is HTMLTextAreaElement {
  return element.localName === 'textarea'
}

export function isSelect(element: Element): element is HTMLSelectElement {
  return element.localName === 'select'
}

export function isField(element: Element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  return isInput(element) || isSelect(element) || isTextArea(element)
}

export function isImage(element: Element): element is HTMLImageElement {
  return element.localName === 'img'
}

export function isIframe(element: Element): element is HTMLIFrameElement {
  return element.localName === 'iframe'
}
