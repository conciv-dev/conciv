import {isElement, isShadowRoot} from '../realm.js'

const latinLetters = 'abcdefghijklmnopqrstuvwxyz'
const diacritics = /\p{Diacritic}/gu
const latin = /\p{Script=Latin}/u
const ascii = /^\p{ASCII}*$/u

const specialCase = /^(tr|az|lt)\b/i

function toLocale(tag: string | null | undefined) {
  try {
    return Intl.getCanonicalLocales(tag ? (tag.split(/[.@]/)[0] ?? '').replaceAll('_', '-') : [])[0]
  } catch {
    return undefined
  }
}

function userLocale() {
  if (typeof navigator === 'undefined') {
    return undefined
  }
  return toLocale(navigator.languages?.[0] ?? navigator.language)
}

function createFolder(locale?: string) {
  const collator = new Intl.Collator(locale, {
    sensitivity: 'base',
    usage: 'search',
  })
  const lower = specialCase.test(locale ?? '')
    ? (text: string) => text.toLocaleLowerCase(locale)
    : (text: string) => text.toLowerCase()
  const chars = new Map<string, string>()
  const texts = new Map<string, string>()

  function foldChar(char: string) {
    let folded = chars.get(char)
    if (folded !== undefined) {
      return folded
    }
    const lowered = lower(char)
    if (char < '\u0080') {
      chars.set(char, lowered)
      return lowered
    }
    const stripped = lower(char.normalize('NFD').replace(diacritics, ''))
    if (stripped.length === char.length && stripped !== lowered && collator.compare(char, stripped) === 0) {
      folded = stripped
    } else if (latin.test(char)) {
      folded = [...latinLetters].find((letter) => collator.compare(char, letter) === 0)
    }
    folded ??= lowered.length === char.length ? lowered : char
    chars.set(char, folded)
    return folded
  }

  function fold(text: string) {
    let folded = texts.get(text)
    if (folded !== undefined) {
      return folded
    }
    if (ascii.test(text)) {
      folded = lower(text)
    } else {
      folded = ''
      for (const char of text) {
        folded += foldChar(char)
      }
    }
    if (texts.size > 50_000) {
      texts.clear()
    }
    texts.set(text, folded)
    return folded
  }

  return {locale, fold}
}

const isText = (node: Node): node is Text => node.nodeType === node.TEXT_NODE

function composedHops(node: Node) {
  const hops = [node]
  let at: Node | null | undefined = node
  while (at) {
    const next: Node | null | undefined =
      (isElement(at) || isText(at) ? at.assignedSlot : null) ?? at.parentNode ?? (isShadowRoot(at) ? at.host : null)
    if (next && next !== at.parentNode) {
      hops.push(next)
    }
    at = next
  }
  return hops
}

function composedContains(container: Node, node: Node) {
  return composedHops(node).some((hop) => container.contains(hop))
}

function composedClosest<T extends Element>(node: Node, selector: string, fits?: (found: T) => boolean) {
  for (const hop of composedHops(node)) {
    let found = isElement(hop) ? hop.closest<T>(selector) : null
    while (found) {
      if (!fits || fits(found)) {
        return found
      }
      found = found.parentElement?.closest<T>(selector) ?? null
    }
  }
  return null
}

const following = 4

const isAfter = (node: Node, later: Node) => !!(node.compareDocumentPosition(later) & following)

const documentOrder = (a: Node, b: Node) => (isAfter(a, b) ? -1 : 1)

const walkFrom = 16
const walkPerEntry = 32

function inDocumentOrder<Entry extends {el: HTMLElement}>(entries: Entry[]) {
  const count = entries.length
  const first = entries[0]
  if (count <= 1 || !first) {
    return entries
  }
  const firstParent = first.el.parentNode
  if (firstParent) {
    let sameParent = true
    let contiguous = true
    for (let index = 1; index < count; index++) {
      const el = entries[index]?.el
      if (el?.parentNode !== firstParent) {
        sameParent = false
        break
      }
      if (contiguous && entries[index - 1]?.el.nextElementSibling !== el) {
        contiguous = false
      }
    }
    if (sameParent) {
      if (contiguous) {
        return entries
      }
      if ('firstElementChild' in firstParent) {
        const byElement = new Map<Element, Entry>(entries.map((entry) => [entry.el, entry]))
        const sorted: Entry[] = []
        let budget = count * walkPerEntry
        for (let child = firstParent.firstElementChild; child && budget--; child = child.nextElementSibling) {
          const entry = byElement.get(child)
          if (entry && sorted.push(entry) === count) {
            return sorted
          }
        }
      }
    }
  }
  let container = count < walkFrom ? null : firstParent
  while (container) {
    const holder: Node = container
    if (entries.every((entry) => holder.contains(entry.el))) {
      break
    }
    container = container.parentNode
  }
  if (container) {
    const byElement = new Map<Node, Entry>(entries.map((entry) => [entry.el, entry]))
    const sorted: Entry[] = []
    const walker = first.el.ownerDocument.createTreeWalker(container, 1)
    let budget = count * walkPerEntry
    for (let node: Node | null = container; node && budget--; node = walker.nextNode()) {
      const entry = byElement.get(node)
      if (entry && sorted.push(entry) === count) {
        return sorted
      }
    }
  }
  return entries.toSorted((a, b) => documentOrder(a.el, b.el))
}

function sameValue(a: unknown, b: unknown) {
  if (Object.is(a, b)) {
    return true
  }
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
    return false
  }
  return a.every((item, index) => Object.is(item, b[index]))
}

const isDisabledElement = (el: Element) => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true'

export {
  composedClosest,
  composedContains,
  createFolder,
  documentOrder,
  inDocumentOrder,
  isDisabledElement,
  sameValue,
  userLocale,
}
