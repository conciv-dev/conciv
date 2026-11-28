export * as FrameworksMachine from './frameworks-machine.js'
import {groupBy, keyBy, mapValues} from 'es-toolkit'
import {ParseModuleMachine} from './parse-module-machine.js'

type JsxConfig = {readonly jsxImportSource: string | null; readonly jsx: string | null}

export type FileJsx = {readonly file: string; readonly config: JsxConfig | null}

type Framed = {
  readonly parsed: {readonly imports: readonly string[]; readonly reexports: readonly string[]} | null
  readonly resolved: Readonly<Record<string, {readonly path: string}>>
}

type Edge = {readonly from: string; readonly to: string}

const SCOPE_MARK = '@'
const RELATIVE_MARKS = ['.', '/']
const FRAMEWORKS: Readonly<Record<string, string>> = {
  'solid-js': 'solid',
  react: 'react',
  'react-dom': 'react',
  preact: 'preact',
  vue: 'vue',
  svelte: 'svelte',
}
const REACT = 'react'
const REACT_JSX = ['react', 'react-jsx', 'react-jsxdev', 'react-native']

export function unframed(visited: Readonly<Record<string, Framed>>): readonly string[] {
  return Object.entries(visited).flatMap(([file, visit]) => (ownFramework(visit) === null ? [file] : []))
}

export function readFrameworks(
  visited: Readonly<Record<string, Framed>>,
  configs: readonly FileJsx[],
): Readonly<Record<string, string | null>> {
  const byFile = keyBy(configs, (entry) => entry.file)
  const edges = Object.entries(visited).flatMap(([from, visit]) =>
    Object.values(visit.resolved).map((target) => ({from, to: target.path})),
  )
  const importers = groupBy(edges, (edge) => edge.to)
  const direct = mapValues(
    visited,
    (visit, file) =>
      ownFramework(visit) ?? configuredFramework(ParseModuleMachine.lookupOwn(byFile, file)?.config ?? null),
  )
  return settle(direct, importers)
}

function settle(
  frameworks: Readonly<Record<string, string | null>>,
  importers: Readonly<Record<string, readonly Edge[]>>,
): Readonly<Record<string, string | null>> {
  const next = mapValues(
    frameworks,
    (framework, file) =>
      framework ??
      (ParseModuleMachine.lookupOwn(importers, file) ?? [])
        .map((edge) => ParseModuleMachine.lookupOwn(frameworks, edge.from) ?? null)
        .find((found) => found !== null) ??
      null,
  )
  const known = (record: Readonly<Record<string, string | null>>) =>
    Object.values(record).filter((framework) => framework !== null).length
  return known(next) === known(frameworks) ? next : settle(next, importers)
}

function ownFramework(visit: Framed): string | null {
  const parsed = visit.parsed
  if (parsed === null) return null
  const named = [...parsed.imports, ...parsed.reexports].filter(bare).map(packageName)
  return (
    named.map((name) => ParseModuleMachine.lookupOwn(FRAMEWORKS, name)).find((framework) => framework !== undefined) ??
    null
  )
}

function configuredFramework(config: JsxConfig | null): string | null {
  if (config === null) return null
  if (config.jsxImportSource !== null)
    return ParseModuleMachine.lookupOwn(FRAMEWORKS, packageName(config.jsxImportSource)) ?? null
  return config.jsx !== null && REACT_JSX.includes(config.jsx) ? REACT : null
}

function packageName(request: string): string {
  const parts = request.split('/')
  return (request.startsWith(SCOPE_MARK) ? parts.slice(0, 2) : parts.slice(0, 1)).join('/')
}

function bare(request: string): boolean {
  return !RELATIVE_MARKS.some((mark) => request.startsWith(mark))
}
