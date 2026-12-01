import {readFileSync} from 'node:fs'
import {z} from 'zod'
import {runScript, type CheckRow, type Expectation, type Outcome} from './protocol-check.js'

export type Entry = {[key: string]: unknown}

const RosterSchema = z.object({sites: z.array(z.record(z.string(), z.unknown()))})

export function readEntries(): Entry[] {
  const path = new URL('../../spikes/_roster/sites-v1.json', import.meta.url)
  return RosterSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).sites
}

export function runRoster(sites: Entry[]): Outcome {
  const roster = {v: 1, generatedAt: '2026-11-30T12:00:00Z', sites}
  return runScript('roster-check', ['-'], JSON.stringify(roster))
}

export function withRobots(entry: Entry, allows: boolean): Entry {
  return {...entry, robotsAllowsPath: allows, robotsCheckedAt: '2026-12-01T09:00:00Z'}
}

export function swap(sites: Entry[], index: number, patch: Entry): Entry[] {
  return sites.map((entry, position) => (position === index ? {...entry, ...patch} : entry))
}

export function firstIndex(sites: Entry[], use: string, patch: Entry): number {
  return sites.findIndex(
    (entry) =>
      Array.isArray(entry.usedBy) &&
      entry.usedBy.includes(use) &&
      Object.entries(patch).every(([key, value]) => entry[key] === value),
  )
}

export function rosterRow(
  name: string,
  edit: (sites: Entry[]) => Entry[],
  expects: Expectation[],
  code?: number,
): CheckRow {
  return {name, run: () => runRoster(edit(readEntries())), expects, code}
}
