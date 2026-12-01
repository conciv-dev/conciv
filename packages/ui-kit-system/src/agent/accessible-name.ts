import {isDocument, isElement, isShadowRoot} from '../realm.js'

const implicitRoles: [selector: string, role: string][] = [
  ['button', 'button'],
  ['a[href]', 'link'],
  ['input[type=checkbox][switch]', 'switch'],
  ['input[type=checkbox]', 'checkbox'],
  ['input[type=radio]', 'radio'],
  ['input[type=range]', 'slider'],
  ['dialog', 'dialog'],
  ['h1, h2, h3, h4, h5, h6', 'heading'],
]

const namedByContent = [
  'button',
  'cell',
  'checkbox',
  'columnheader',
  'gridcell',
  'heading',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'row',
  'rowheader',
  'switch',
  'tab',
  'treeitem',
]

function roleOf(el: Element) {
  const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0]
  if (explicit) {
    return explicit
  }
  return implicitRoles.find(([selector]) => el.matches(selector))?.[1] ?? ''
}

function isHidden(el: Element) {
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
    return true
  }
  const style = el.ownerDocument.defaultView?.getComputedStyle(el)
  return style?.display === 'none' || style?.visibility === 'hidden'
}

function byId(el: Element, id: string) {
  const root = el.getRootNode()
  return isDocument(root) || isShadowRoot(root) ? root.getElementById(id) : null
}

function labelledByOf(el: Element) {
  return (el.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .flatMap((id) => {
      const label = id ? byId(el, id) : null
      return label ? [label] : []
    })
    .map((label) => label.getAttribute('aria-label') ?? contentOf(label, true))
    .join(' ')
}

function embeddedName(el: Element) {
  if (el.localName === 'img') {
    return el.getAttribute('alt') ?? ''
  }
  if (el.localName === 'fieldset') {
    const legend = [...el.children].find((child) => child.localName === 'legend')
    return legend ? contentOf(legend) : ''
  }
  if (el.localName !== 'svg') {
    return ''
  }
  return [...el.children].find((child) => child.localName === 'title')?.textContent ?? ''
}

function nameWithin(el: Element, labelling: boolean, hidden: boolean) {
  if (el.matches('input, select, textarea')) {
    return ''
  }
  const own = (!labelling && labelledByOf(el)) || el.getAttribute('aria-label')?.trim() || embeddedName(el)
  if (own) {
    return ` ${own} `
  }

  if (el.localName === 'svg') {
    return ''
  }
  const content = contentOf(el, labelling, hidden)
  const title = el.getAttribute('title')
  return content || (title ? ` ${title} ` : '')
}

function contentOf(el: Element, labelling = false, hidden?: boolean) {
  let text = ''
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.nodeValue
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      hidden ??= isHidden(el)
      if (!isElement(node) || (!hidden && isHidden(node))) {
        continue
      }
      const name = nameWithin(node, labelling, hidden)
      text += apart(node, name) ? ` ${name} ` : name
    }
  }
  return text
}

function apart(el: Element, name: string) {
  const display = el.ownerDocument.defaultView?.getComputedStyle(el).display
  return !!display && display !== 'inline' && (!display.startsWith('inline') || !!name.trim())
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim()

type Labelable = Element & {labels: NodeListOf<HTMLLabelElement>}

const isLabelable = (el: Element): el is Labelable =>
  'labels' in el &&
  typeof el.labels === 'object' &&
  el.labels !== null &&
  'item' in el.labels &&
  typeof el.labels.item === 'function'

function labelElements(el: Element) {
  return isLabelable(el) ? [...el.labels] : []
}

const labelsOf = (el: Element) =>
  labelElements(el)
    .map((label) => contentOf(label))
    .join(' ')

const nameSources = [
  labelledByOf,
  (el: Element) => el.getAttribute('aria-label') ?? '',
  labelsOf,
  embeddedName,
  (el: Element) => (namedByContent.includes(roleOf(el)) ? contentOf(el) : ''),
  (el: Element) => el.getAttribute('title') ?? '',
]

const labelsLast = [...nameSources.filter((source) => source !== labelsOf), labelsOf]

function firstName(el: Element, sources: typeof nameSources) {
  for (const source of sources) {
    const name = collapse(source(el))
    if (name) {
      return name
    }
  }
  return ''
}

function accessibleName(el: Element) {
  return firstName(el, nameSources)
}

function hasAccessibleName(el: Element) {
  return firstName(el, labelsLast) !== ''
}

export {accessibleName, apart, hasAccessibleName, labelElements, namedByContent, roleOf}
