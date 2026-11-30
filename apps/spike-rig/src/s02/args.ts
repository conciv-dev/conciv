import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {COLD_LOADS, CONTENTION_LOAD, SETTLE_MS, WARM_LOADS} from './model.js'

const DEFAULT_EXTENSION_DIST = fileURLToPath(new URL('../../../extension/dist/', import.meta.url))

const USAGE = [
  'usage: s02 --runs-dir <dir> [--sites pilot|roster] [--slice-id <id>] [--only <siteKey,...>]',
  '           [--cold <n>] [--warm <n>] [--settle-ms <n>] [--check-only] [--extension-dir <dir>] [--max-load <n>]',
  '           [--quiet-lease] [--h19-approved]',
].join('\n')

const VALUE_FLAGS: readonly string[] = [
  '--runs-dir',
  '--sites',
  '--slice-id',
  '--only',
  '--cold',
  '--warm',
  '--settle-ms',
  '--extension-dir',
  '--max-load',
]

const SWITCH_FLAGS: readonly string[] = ['--check-only', '--quiet-lease', '--h19-approved']

export type Options = {
  runsDir: string
  sites: 'pilot' | 'roster'
  sliceId: string
  only: string[]
  cold: number
  warm: number
  checkOnly: boolean
  extensionDir: string
  maxLoad: number
  settleMs: number
  quietLease: boolean
  h19Approved: boolean
}

type RawArgs = {values: Map<string, string>; switches: Set<string>}

function usageError(message: string): string {
  return `usage error: ${message}\n${USAGE}`
}

function splitArg(arg: string): [string, string | undefined] {
  const at = arg.indexOf('=')
  return at < 0 ? [arg, undefined] : [arg.slice(0, at), arg.slice(at + 1)]
}

function acceptSwitch(raw: RawArgs, flag: string, inline: string | undefined): string | undefined {
  if (inline !== undefined) return `${flag} takes no value`
  raw.switches.add(flag)
  return undefined
}

function acceptValue(
  raw: RawArgs,
  flag: string,
  inline: string | undefined,
  next: string | undefined,
): string | undefined {
  const value = inline ?? next
  if (value === undefined || (inline === undefined && value.startsWith('--'))) return `${flag} needs a value`
  raw.values.set(flag, value)
  return undefined
}

function accept(
  raw: RawArgs,
  arg: string,
  flag: string,
  inline: string | undefined,
  next: string | undefined,
): string | undefined {
  if (raw.values.has(flag) || raw.switches.has(flag)) return `${flag} is given twice`
  if (SWITCH_FLAGS.includes(flag)) return acceptSwitch(raw, flag, inline)
  if (!VALUE_FLAGS.includes(flag)) return `unknown argument ${arg}`
  return acceptValue(raw, flag, inline, next)
}

function readArgs(args: readonly string[]): RawArgs | string {
  const raw: RawArgs = {values: new Map(), switches: new Set()}
  let index = 0
  while (index < args.length) {
    const arg = args[index] ?? ''
    const [flag, inline] = splitArg(arg)
    const error = accept(raw, arg, flag, inline, args[index + 1])
    if (error !== undefined) return usageError(error)
    index += VALUE_FLAGS.includes(flag) && inline === undefined ? 2 : 1
  }
  return raw
}

function parseCount(raw: string | undefined, fallback: number): number | undefined {
  if (raw === undefined) return fallback
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : undefined
}

function parseMaxLoad(raw: string | undefined): number | undefined {
  if (raw === undefined) return CONTENTION_LOAD
  const parsed = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : Number.NaN
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

type Numbers = {cold: number; warm: number; settleMs: number; maxLoad: number}

function readNumbers(values: ReadonlyMap<string, string>): Numbers | string {
  const cold = parseCount(values.get('--cold'), COLD_LOADS)
  const warm = parseCount(values.get('--warm'), WARM_LOADS)
  const settleMs = parseCount(values.get('--settle-ms'), SETTLE_MS)
  const maxLoad = parseMaxLoad(values.get('--max-load'))
  if (cold === undefined) return usageError('--cold must be a whole number of loads, 0 or more')
  if (warm === undefined) return usageError('--warm must be a whole number of loads, 0 or more')
  if (settleMs === undefined) return usageError('--settle-ms must be a whole number of milliseconds, 0 or more')
  if (maxLoad === undefined) return usageError('--max-load must be a finite number greater than 0')
  return {cold, warm, settleMs, maxLoad}
}

function readText(values: ReadonlyMap<string, string>, flag: string, fallback: string | undefined): string | undefined {
  const value = values.get(flag) ?? fallback
  return value === '' ? undefined : value
}

export function parseOptions(args: readonly string[]): Options | string {
  const raw = readArgs(args)
  if (typeof raw === 'string') return raw
  const runsDir = readText(raw.values, '--runs-dir', undefined)
  const sliceId = readText(raw.values, '--slice-id', '0.29')
  const extensionDir = readText(raw.values, '--extension-dir', DEFAULT_EXTENSION_DIST)
  const sites = raw.values.get('--sites') ?? 'pilot'
  const only = raw.values.get('--only')?.split(',') ?? []
  const numbers = readNumbers(raw.values)
  if (runsDir === undefined) return usageError('--runs-dir is required and must not be empty')
  if (sites !== 'pilot' && sites !== 'roster') return usageError('--sites must be pilot or roster')
  if (sliceId === undefined || extensionDir === undefined)
    return usageError('--slice-id and --extension-dir must not be empty')
  if (only.includes('')) return usageError('--only is a comma-separated list of Site keys')
  if (typeof numbers === 'string') return numbers
  const checkOnly = raw.switches.has('--check-only')
  return {
    runsDir: resolve(runsDir),
    sites,
    sliceId,
    only,
    cold: checkOnly ? 0 : numbers.cold,
    warm: checkOnly ? 0 : numbers.warm,
    checkOnly,
    extensionDir: resolve(extensionDir),
    maxLoad: numbers.maxLoad,
    settleMs: numbers.settleMs,
    quietLease: raw.switches.has('--quiet-lease'),
    h19Approved: raw.switches.has('--h19-approved'),
  }
}
