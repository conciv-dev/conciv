import {z} from 'zod'

export type StoredEntry = {promptStart: number; promptEnd: number; file: string; firstLine: number; lastLine: number}

const RangeSchema = z.tuple([z.number().int(), z.number().int()])
const QUOTED = /^(["'])(.*)\1$/

function unquote(value: string): string {
  const match = QUOTED.exec(value)
  return match?.[2] ?? value
}

type Draft = {promptLines: number[]; lines: number[]; file: string | null}
type Section = 'promptLines' | 'lines'

function finish(draft: Draft | null): StoredEntry[] {
  if (draft === null || draft.file === null) return []
  const prompt = RangeSchema.safeParse(draft.promptLines)
  const lines = RangeSchema.safeParse(draft.lines)
  if (!prompt.success || !lines.success) return []
  return [
    {
      promptStart: prompt.data[0],
      promptEnd: prompt.data[1],
      file: draft.file,
      firstLine: lines.data[0],
      lastLine: lines.data[1],
    },
  ]
}

function readSection(name: string | undefined): Section | null {
  return name === 'lines' || name === 'promptLines' ? name : null
}

function readLine(draft: Draft, section: Section | null, line: string): Section | null {
  const field = /^ {4}(\w+):\s*(.*)$/.exec(line)
  if (field !== null) {
    if (field[1] === 'file') draft.file = unquote(field[2] ?? '')
    return readSection(field[1])
  }
  const item = /^ {6}- (\d+)$/.exec(line)
  if (item !== null && section !== null) draft[section].push(Number(item[1]))
  return section
}

export function parseStoredAttribution(yaml: string): StoredEntry[] {
  const entries: StoredEntry[] = []
  let draft: Draft | null = null
  let section: Section | null = null
  for (const line of yaml.split('\n')) {
    if (line.startsWith('  - promptLines:')) {
      entries.push(...finish(draft))
      draft = {promptLines: [], lines: [], file: null}
      section = 'promptLines'
    } else if (draft !== null) {
      section = readLine(draft, section, line)
    }
  }
  entries.push(...finish(draft))
  return entries
}
