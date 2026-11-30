import type {Capture} from './schema.js'

export type RedactionKind = Capture['redactions'][number]['kind']
export type Tally = Map<RedactionKind, number>

export type Scrubber = {
  text: (value: string) => string
  href: (value: string) => string
}

const KIND_ORDER: RedactionKind[] = [
  'form-value',
  'password',
  'hidden-input',
  'email',
  'card',
  'query',
  'screenshot-region',
]

const URL_IN_TEXT = /\b(?:https?|ftp|wss?):\/\/[^\s<>"')]+/gi
const BARE_QUERY = /\?[\w.%[\]-]+=\S*/g
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
const CARD_RUN = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g
const USERINFO = /^([a-z][a-z0-9+.-]*:\/\/)[^/@\s]*@/i
const OPAQUE_SCHEME = /^(?:javascript|data|blob|mailto|tel|sms|vbscript):/i
const IGNORED_KNOWN = /^(?:true|false|null|none|undefined|yes|no|on|off)$/i
const MIN_KNOWN_LENGTH = 4
const MAX_KNOWN_LENGTH = 500

const encoder = new TextEncoder()

export function byteLength(value: string): number {
  return encoder.encode(value).length
}

export function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function capText(value: string, max: number): string {
  if (value.length <= max) return value
  const cut = value.slice(0, max - 1)
  const last = cut.charCodeAt(cut.length - 1)
  const safe = last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut
  return `${safe}…`
}

export function createTally(): Tally {
  return new Map()
}

export function bump(tally: Tally, kind: RedactionKind, by = 1): void {
  if (by > 0) tally.set(kind, (tally.get(kind) ?? 0) + by)
}

export function mergeTallies(into: Tally, from: Tally): void {
  for (const [kind, count] of from) into.set(kind, Math.max(into.get(kind) ?? 0, count))
}

export function listRedactions(tally: Tally): Capture['redactions'] {
  return KIND_ORDER.flatMap((kind) => {
    const count = tally.get(kind) ?? 0
    return count > 0 ? [{kind, count}] : []
  })
}

function luhnValid(digits: string): boolean {
  let sum = 0
  let doubled = false
  for (let index = digits.length - 1; index >= 0; index--) {
    let digit = digits.charCodeAt(index) - 48
    if (doubled) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    doubled = !doubled
  }
  return sum % 10 === 0
}

function luhnCard(run: string): boolean {
  const digits = run.replace(/\D/g, '')
  return digits.length >= 13 && digits.length <= 19 && luhnValid(digits)
}

export function countSensitiveIn(tally: Tally, value: string): void {
  bump(tally, 'email', value.match(EMAIL)?.length ?? 0)
  bump(tally, 'card', (value.match(CARD_RUN) ?? []).filter(luhnCard).length)
}

export function usableKnownValue(value: string): string | undefined {
  const trimmed = value.trim()
  if (trimmed.length < MIN_KNOWN_LENGTH || trimmed.length > MAX_KNOWN_LENGTH) return undefined
  return IGNORED_KNOWN.test(trimmed) ? undefined : trimmed
}

function stripUrl(url: string, tally: Tally): string {
  const tailAt = url.search(/[?#]/)
  const tail = tailAt === -1 ? '' : url.slice(tailAt)
  if (/^\?[^#]/.test(tail) || /#.*=/.test(tail)) bump(tally, 'query')
  const head = tailAt === -1 ? url : url.slice(0, tailAt)
  return head.replace(USERINFO, '$1')
}

export function createScrubber(tally: Tally, knownValues: Iterable<string>): Scrubber {
  const known = Array.from(new Set(knownValues)).toSorted((left, right) => right.length - left.length)

  function replaceKnown(value: string): string {
    let result = value
    for (const secret of known) {
      const parts = result.split(secret)
      if (parts.length === 1) continue
      bump(tally, 'form-value', parts.length - 1)
      result = parts.join('[value]')
    }
    return result
  }

  function text(value: string): string {
    return replaceKnown(value)
      .replace(URL_IN_TEXT, (url) => stripUrl(url, tally))
      .replace(BARE_QUERY, () => {
        bump(tally, 'query')
        return ''
      })
      .replace(EMAIL, () => {
        bump(tally, 'email')
        return '[email]'
      })
      .replace(CARD_RUN, (run) => {
        if (!luhnCard(run)) return run
        bump(tally, 'card')
        return '[card]'
      })
  }

  function href(value: string): string {
    const trimmed = value.trim()
    if (OPAQUE_SCHEME.test(trimmed)) {
      if (/^mailto:/i.test(trimmed)) bump(tally, 'email')
      return ''
    }
    return text(stripUrl(trimmed, tally))
  }

  return {text, href}
}
