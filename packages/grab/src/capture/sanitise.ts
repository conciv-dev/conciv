import {buildAnchor} from './anchor.js'
import {isEditableHost, readFieldValues} from './fields.js'
import {serialiseElement, type OutlineContext, type SensitiveEntry} from './outline.js'
import {
  bump,
  capText,
  collapse,
  createScrubber,
  createTally,
  listRedactions,
  mergeTallies,
  type Tally,
  usableKnownValue,
} from './redact.js'
import {CAPTURE_OUTLINE_MAX_BYTES, CAPTURE_PICK_HTML_MAX_BYTES, CaptureSchema, type Capture} from './schema.js'

export type CaptureOptions = {siteKey: string; pick?: Element}

const OUTLINE_BUDGET = CAPTURE_OUTLINE_MAX_BYTES - 4096
const PICK_BUDGET = CAPTURE_PICK_HTML_MAX_BYTES - 2048
const TITLE_MAX = 200
const TOKEN_LIKE = /^(?=.*\d)(?=.*[A-Za-z]).{8,}$/
const PICK_STYLES = [
  'display',
  'position',
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'padding',
  'margin',
  'border-radius',
  'width',
  'height',
]

function readSearchParams(doc: Document): URLSearchParams {
  const location = doc.location
  if (!location) return new URLSearchParams()
  const hash = location.hash.includes('=') ? location.hash.slice(1) : ''
  return new URLSearchParams(`${location.search.replace(/^\?/, '')}&${hash}`)
}

function collectKnownValues(doc: Document): Set<string> {
  const known = new Set<string>()
  const fields = doc.querySelectorAll('input, textarea, select, [contenteditable]')
  const values = Array.from(fields).flatMap((field) => {
    if (field.localName === 'select' || field.localName === 'textarea' || field.localName === 'input')
      return readFieldValues(field)
    return isEditableHost(field) ? readFieldValues(field).filter((value) => value.length <= 200) : []
  })
  const hidden = Array.from(doc.querySelectorAll('input[type="hidden" i]')).map(
    (field) => field.getAttribute('value') ?? '',
  )
  const params = Array.from(readSearchParams(doc).values()).filter((value) => TOKEN_LIKE.test(value))
  for (const value of [...values, ...hidden, ...params]) {
    const usable = usableKnownValue(value)
    if (usable !== undefined) known.add(usable)
  }
  return known
}

function readViewport(doc: Document): {w: number; h: number} {
  const win = doc.defaultView
  const width = win?.innerWidth || doc.documentElement.clientWidth || 1
  const height = win?.innerHeight || doc.documentElement.clientHeight || 1
  return {w: Math.max(1, Math.round(width)), h: Math.max(1, Math.round(height))}
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0
}

export function captureDocument(doc: Document, options: CaptureOptions): Capture {
  const tally = createTally()
  const known = collectKnownValues(doc)
  const scrub = createScrubber(tally, known)
  const sensitive: SensitiveEntry[] = []
  bump(tally, 'query', Array.from(readSearchParams(doc).keys()).length)
  const root = doc.body ?? doc.documentElement
  const outlineContext: OutlineContext = {doc, scrub, tally, sensitive, budget: {remaining: OUTLINE_BUDGET}}
  const outline = serialiseElement(root, outlineContext)
  const pick = options.pick === undefined ? undefined : readPick(doc, options.pick, known, tally)
  const urlPath = scrub.text(doc.location?.pathname ?? '/').replace(/[?#]/g, '')
  const capture = {
    v: 1,
    siteKey: options.siteKey,
    urlPath: urlPath.startsWith('/') ? urlPath : '/',
    title: capText(scrub.text(collapse(doc.title)), TITLE_MAX),
    viewport: readViewport(doc),
    ...(pick === undefined ? {} : {pick}),
    outline,
    ...(sensitive.length === 0 ? {} : {sensitive}),
    redactions: listRedactions(tally),
  }
  return CaptureSchema.parse(capture)
}

function readPick(doc: Document, element: Element, known: Set<string>, outer: Tally): Capture['pick'] {
  const scratch = createTally()
  const scrub = createScrubber(scratch, known)
  const context: OutlineContext = {doc, scrub, tally: scratch, sensitive: [], budget: {remaining: PICK_BUDGET}}
  const html = serialiseElement(element, context)
  mergeTallies(outer, scratch)
  const win = doc.defaultView
  const computed = win?.getComputedStyle(element)
  const styles: Record<string, string> = {}
  for (const name of PICK_STYLES) {
    const value = computed?.getPropertyValue(name) ?? ''
    if (value !== '' && !value.includes('url(')) styles[name] = scrub.text(value)
  }
  const rect = element.getBoundingClientRect()
  return {
    anchor: buildAnchor(doc, element, scrub),
    html,
    styles,
    rect: {
      x: finite(rect.x),
      y: finite(rect.y),
      w: Math.max(0, finite(rect.width)),
      h: Math.max(0, finite(rect.height)),
    },
  }
}
