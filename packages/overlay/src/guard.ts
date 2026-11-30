import type {Capture} from '@conciv/grab/capture'
import type {CompileError} from './compile-types.js'
import {indexPath, keyPath, preview, ROOT_PATH} from './paths.js'
import type {Anchor, Op, Overlay} from './schema.js'

type SensitiveEntry = NonNullable<Capture['sensitive']>[number]

export type GuardOutcome = {errors: CompileError[]; warnings: string[]}

const BLOCKING_REASONS: SensitiveEntry['reason'][] = ['password', 'cc', 'otp', 'payment-frame']
const LANDMARK_ROLES = ['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'form', 'region']
const WHITESPACE = /\s+/g

function normalizeSelector(selector: string): string {
  return selector.replace(WHITESPACE, ' ').trim()
}

function readSelectors(anchor: Anchor): string[] {
  return [anchor.css, ...(anchor.alt ?? [])].map(normalizeSelector)
}

function sharesSelector(anchor: Anchor, other: Anchor): boolean {
  const known = readSelectors(other)
  return readSelectors(anchor).some((selector) => known.includes(selector))
}

function readTargets(op: Op): {field: string; anchor: Anchor}[] {
  const target = {field: 'target', anchor: op.target}
  return op.kind === 'move' ? [target, {field: 'to', anchor: op.to}] : [target]
}

function checkTarget(op: Op, index: number, field: string, anchor: Anchor, entries: SensitiveEntry[]): GuardOutcome {
  const path = keyPath(indexPath(keyPath(ROOT_PATH, 'ops'), index), field)
  const outcome: GuardOutcome = {errors: [], warnings: []}
  for (const entry of entries.filter((candidate) => sharesSelector(anchor, candidate.anchor))) {
    const message = `${op.kind} ${field} ${preview(anchor.css)} matches a ${entry.reason} element on the captured page`
    if (BLOCKING_REASONS.includes(entry.reason)) outcome.errors.push({path, code: 'sensitive-block', message})
    else outcome.warnings.push(`${path} ${message}`)
  }
  return outcome
}

export function checkSensitiveTargets(overlay: Overlay, capture: Capture | undefined): GuardOutcome {
  const entries = capture?.sensitive ?? []
  const outcomes = overlay.ops.flatMap((op, index) =>
    readTargets(op).map(({field, anchor}) => checkTarget(op, index, field, anchor, entries)),
  )
  return {
    errors: outcomes.flatMap((outcome) => outcome.errors),
    warnings: outcomes.flatMap((outcome) => outcome.warnings),
  }
}

function isLandmark(role: string | undefined): boolean {
  return (
    role !== undefined &&
    role
      .toLowerCase()
      .split(WHITESPACE)
      .some((token) => LANDMARK_ROLES.includes(token))
  )
}

export function findLandmarkWarnings(overlay: Overlay): string[] {
  return overlay.ops.flatMap((op, index) => {
    if ((op.kind !== 'hide' && op.kind !== 'move') || !isLandmark(op.target.role)) return []
    const path = indexPath(keyPath(ROOT_PATH, 'ops'), index)
    return [`${path} ${op.kind} targets the ${op.target.role} landmark ${preview(op.target.css)}`]
  })
}
