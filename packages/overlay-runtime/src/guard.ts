const CREDENTIAL_FIELDS = 'input[type="password" i], [autocomplete^="cc-" i]'
const FRAMES = 'iframe'

function isCrossOriginFrame(doc: Document, frame: Element): boolean {
  const source = frame.getAttribute('src')
  if (source === null || source.trim() === '') return false
  try {
    return new URL(source, doc.baseURI).origin !== (doc.location?.origin ?? '')
  } catch {
    return true
  }
}

function within(element: Element, selector: string): Element[] {
  return [...(element.matches(selector) ? [element] : []), ...Array.from(element.querySelectorAll(selector))]
}

export function isSensitiveTarget(element: Element): boolean {
  const doc = element.ownerDocument
  if (within(element, CREDENTIAL_FIELDS).length > 0) return true
  return within(element, FRAMES).some((frame) => isCrossOriginFrame(doc, frame))
}
