export * as CompileMachine from './compile-machine.js'
import {relative} from 'node:path'
import {stripVTControlCharacters} from 'node:util'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import type {Transition} from '../machine-driver.js'

export type CompileError = {
  readonly message: string
  readonly file: string | null
  readonly line: number | null
  readonly column: number | null
}

export type CompileState = {
  readonly failed: CompileError | null
  readonly updates: number
  readonly lastUpdateAt: number | null
}

export type CompileEvent =
  | {
      readonly type: 'diagnostic'
      readonly diagnostic: Bundler.Diagnostic
      readonly cwd: string
      readonly at: number
    }
  | {readonly type: 'status'; readonly status: Bundler.Status}

export const initialCompile: CompileState = {failed: null, updates: 0, lastUpdateAt: null}

export type SettleStep = {readonly type: 'quiet'} | {readonly type: 'wait'; readonly ms: number}

export function settleStep(input: {
  readonly lastUpdateAt: number | null
  readonly now: number
  readonly startedAt: number
  readonly quiet: number
  readonly wait: number
}): SettleStep {
  const quietFor = input.lastUpdateAt === null ? Number.POSITIVE_INFINITY : input.now - input.lastUpdateAt
  if (quietFor >= input.quiet) return {type: 'quiet'}
  const left = input.startedAt + input.quiet + input.wait - input.now
  if (left <= 0) return {type: 'quiet'}
  return {type: 'wait', ms: Math.min(input.quiet - quietFor, left)}
}

export function compileTransition(state: CompileState, event: CompileEvent): Transition<CompileState, never> {
  if (event.type === 'status')
    return {state: event.status === 'connected' ? {...state, failed: null} : state, effects: []}
  const {diagnostic} = event
  if (diagnostic.kind === 'build-error')
    return {
      state: {...state, failed: compileError(diagnostic, event.cwd)},
      effects: [],
    }
  if (diagnostic.kind !== 'hmr-update') return {state, effects: []}
  return {
    state: {...state, updates: state.updates + 1, lastUpdateAt: event.at, failed: null},
    effects: [],
  }
}

function sourcePath(file: string | null): string | null {
  return file === null ? null : (file.split('?')[0] ?? file)
}

function compileError(diagnostic: Extract<Bundler.Diagnostic, {readonly kind: 'build-error'}>, cwd: string) {
  const lines = stripVTControlCharacters(diagnostic.message)
    .split('\n')
    .map((line) => line.trim())
  const file = sourcePath(diagnostic.file)
  return {
    message: lines.find((line) => line !== '') ?? diagnostic.message,
    file: file === null ? null : relative(cwd, file),
    line: diagnostic.loc?.line ?? null,
    column: diagnostic.loc?.column ?? null,
  } satisfies CompileError
}

export function compileLine(error: CompileError): string {
  const place = [error.file, error.line, error.column].filter((part) => part !== null).join(':')
  return place === '' ? error.message : `${place}: ${error.message}`
}
