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

export type CompileState = {readonly failed: CompileError | null; readonly sourceFile: string | null}

export type CompileEvent = {readonly type: 'diagnostic'; readonly diagnostic: Bundler.Diagnostic; readonly cwd: string}

export const initialCompile: CompileState = {failed: null, sourceFile: null}

export function compileTransition(state: CompileState, event: CompileEvent): Transition<CompileState, never> {
  const {diagnostic} = event
  if (diagnostic.kind === 'build-error')
    return {state: {failed: compileError(diagnostic, event.cwd), sourceFile: sourcePath(diagnostic.file)}, effects: []}
  if (diagnostic.kind !== 'hmr-update' || state.failed === null) return {state, effects: []}
  const fixed = state.sourceFile === null || sourcePath(diagnostic.file) === state.sourceFile
  return {state: fixed ? initialCompile : state, effects: []}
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
