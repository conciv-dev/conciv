export const CONCIV_UI =
  '[data-conciv-root], [data-conciv-overlay], [data-conciv-fonts], [data-conciv-properties], [data-conciv-toast], [data-conciv-mirror]'

const UNRENDERED: readonly string[] = ['script', 'style', 'link', 'meta', 'noscript', 'template', 'title', 'base']

const readable = (element: HTMLElement): boolean =>
  !UNRENDERED.includes(element.tagName.toLowerCase()) && !element.matches(CONCIV_UI)

const isHtmlElement = (node: Element): node is HTMLElement => {
  const view = node.ownerDocument.defaultView
  return view !== null && node instanceof view.HTMLElement
}

export const readChildren = (element: HTMLElement): readonly HTMLElement[] =>
  Array.from(element.children).filter(isHtmlElement).filter(readable)
