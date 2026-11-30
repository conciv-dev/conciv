import {compileOverlaySource, type CompileResult} from '../../src/compile-entry.js'

export const validSources = import.meta.glob<string>('../fixtures/c-03/source/valid/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
})

export const invalidSources = import.meta.glob<string>('../fixtures/c-03/source/invalid/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
})

export const validOverlayJson = import.meta.glob<unknown>('../fixtures/i-01/valid/*.json', {
  eager: true,
  import: 'default',
})

export const SOURCE_HEADER = "import type {Overlay} from '@internal/overlay'\n\n"

export function renderSource(value: unknown): string {
  return `${SOURCE_HEADER}export const overlay: Overlay = ${JSON.stringify(value, null, 2)}\n`
}

export function readFixtureName(path: string): string {
  return (
    path
      .split('/')
      .at(-1)
      ?.replace(/\.txt$/, '') ?? path
  )
}

export function readExpectedCode(path: string): string {
  return readFixtureName(path).split('--')[0] ?? ''
}

export function readOutcome(result: CompileResult): string {
  if (!result.ok) return [...new Set(result.errors.map((error) => error.code))].join(',')
  return result.warnings.a11y.length + result.warnings.sensitive.length > 0 ? 'ok+warn' : 'ok'
}

export function readHash(result: CompileResult): string {
  return result.ok ? result.overlayHash : ''
}

export function readOverlay(result: CompileResult): unknown {
  return result.ok ? result.overlay : result
}

function insertOverlay(html: string): unknown {
  return {v: 1, ops: [{id: 'add', kind: 'insert', target: {css: 'main'}, position: 'append', html}]}
}

export function compileHtml(html: string): CompileResult {
  return compileOverlaySource(renderSource(insertOverlay(html)))
}

export function hideOverlay(target: Record<string, unknown>, extra: Record<string, unknown> = {}): unknown {
  return {v: 1, ops: [{id: 'hide-it', kind: 'hide', target, ...extra}]}
}

export function repeatSource(prefix: string, unit: string, count: number, suffix = ''): string {
  return `${SOURCE_HEADER}export const overlay: Overlay = ${prefix}${unit.repeat(count)}${suffix}\n`
}

export function annotationSource(unit: string, count: number): string {
  return `${SOURCE_HEADER}export const overlay: Overlay${unit.repeat(count)} = {v: 1, ops: []}\n`
}
