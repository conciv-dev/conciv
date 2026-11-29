export * as RolesMachine from './roles-machine.js'
import type {DesignNode, Role} from '../model/design.js'

const PLACEHOLDER_WRAPPERS: Readonly<Record<string, string>> = {'[': ']', '{': '}'}
const SIGN = /^[+\-−]/u
const NUMBER = /^\d(?:[\d,.    ']*\d)?$/u
const CURRENCY = /[$¢-¥₠-⃏]/u
const DATE = /^\d+([/.-])\d+\1\d+$/u
const IDENTIFIER = /^[\p{L}\d\-_#/]+$/u

export function assignRoles(node: DesignNode): DesignNode {
  const children = node.children.map(assignRoles)
  if (node.kind.type !== 'text' || node.kind.role !== undefined) return {...node, children}
  return {...node, kind: {...node.kind, role: readRole(node.kind.text)}, children}
}

export function readRole(text: string): Role {
  const trimmed = text.trim()
  if (placeholder(trimmed)) return 'placeholder'
  if (data(trimmed)) return 'data'
  return 'unknown'
}

function placeholder(text: string): boolean {
  const closing = PLACEHOLDER_WRAPPERS[text.charAt(0)]
  if (closing !== undefined && text.length > 2 && text.endsWith(closing)) return true
  return text.toLowerCase().includes('lorem ipsum')
}

function data(text: string): boolean {
  return currencyAmount(text) || percentage(text) || DATE.test(text) || numeric(text) || identifier(text)
}

function unsigned(text: string): string {
  return text.replace(SIGN, '')
}

function numeric(text: string): boolean {
  return NUMBER.test(unsigned(text))
}

function currencyAmount(text: string): boolean {
  const characters = [...unsigned(text)]
  const first = characters[0] ?? ''
  const last = characters.at(-1) ?? ''
  if (CURRENCY.test(first)) return numeric(characters.slice(1).join('').trim())
  if (CURRENCY.test(last)) return numeric(characters.slice(0, -1).join('').trim())
  return false
}

function percentage(text: string): boolean {
  return text.endsWith('%') && numeric(text.slice(0, -1).trim())
}

function identifier(text: string): boolean {
  return IDENTIFIER.test(text) && /\d/u.test(text) && /\D/u.test(text)
}
