import {OverlaySchema} from '@internal/overlay'
import {parseMatchPattern} from './match-pattern.js'
import type {AppliedReport, ExtensionMessage, Variant} from './types.js'

type Check = (value: unknown) => boolean
type Body = Record<string, unknown>
type Reader = (body: Body) => ExtensionMessage | undefined
type VariantFields = Omit<Variant, 'overlay'>

const VARIANT_ID = /^[a-z0-9][a-z0-9-]{0,62}$/
const STATUSES = ['applied', 'moved', 'missing', 'blocked', 'error']
const STRATEGIES = ['css', 'alt', 'role-text', 'text']

function isRecord(value: unknown): value is Body {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString: Check = (value) => typeof value === 'string'
const isNumber: Check = (value) => typeof value === 'number'
const isBoolean: Check = (value) => typeof value === 'boolean'
const isVariantId: Check = (value) => typeof value === 'string' && VARIANT_ID.test(value)
const isSitePattern: Check = (value) => typeof value === 'string' && parseMatchPattern(value) !== undefined

function optional(check: Check): Check {
  return (value) => value === undefined || check(value)
}

function oneOf(options: readonly string[]): Check {
  return (value) => typeof value === 'string' && options.includes(value)
}

function eachItem(check: Check, minimum: number): Check {
  return (value) => Array.isArray(value) && value.length >= minimum && value.every(check)
}

function hasShape(value: unknown, shape: Record<string, Check>): boolean {
  return isRecord(value) && Object.entries(shape).every(([key, check]) => check(value[key]))
}

function nested(fields: Record<string, Check>): Check {
  return (value) => hasShape(value, fields)
}

const OP_HEALTH_SHAPE = {
  opId: isString,
  status: oneOf(STATUSES),
  strategy: optional(oneOf(STRATEGIES)),
  detail: optional(isString),
}

const REPORT_SHAPE = {
  variantId: isString,
  health: eachItem(nested(OP_HEALTH_SHAPE), 0),
  timing: nested({storageReadMs: isNumber, appliedAtMs: isNumber}),
}

const VARIANT_SHAPE = {variantId: isVariantId, name: isString, enabled: isBoolean, match: eachItem(isSitePattern, 1)}

function isReport(value: unknown): value is AppliedReport {
  return hasShape(value, REPORT_SHAPE)
}

function isVariantFields(value: unknown): value is VariantFields {
  return hasShape(value, VARIANT_SHAPE)
}

function readVariant(value: unknown): Variant | undefined {
  const overlay = OverlaySchema.safeParse(isRecord(value) ? value.overlay : undefined)
  if (!overlay.success || !isVariantFields(value)) return undefined
  return {
    variantId: value.variantId,
    name: value.name,
    enabled: value.enabled,
    match: value.match,
    overlay: overlay.data,
  }
}

const READERS: Record<string, Reader> = {
  'health.get': () => ({type: 'health.get'}),
  'variant.remove': (body) =>
    typeof body.variantId === 'string' ? {type: 'variant.remove', variantId: body.variantId} : undefined,
  'variant.put': (body) => {
    const variant = readVariant(body.variant)
    return variant === undefined ? undefined : {type: 'variant.put', variant}
  },
  'overlay.applied': (body) => (isReport(body.report) ? {type: 'overlay.applied', report: body.report} : undefined),
}

function readType(value: unknown): string | undefined {
  return isRecord(value) && typeof value.type === 'string' && Object.hasOwn(READERS, value.type)
    ? value.type
    : undefined
}

export function readMessage(value: unknown): ExtensionMessage | undefined {
  const type = readType(value)
  return type === undefined || !isRecord(value) ? undefined : READERS[type]?.(value)
}
