import {readdirSync, readFileSync} from 'node:fs'
import {basename, join, relative} from 'node:path'
import {z} from 'zod'
import type {Consent} from './consent.js'

export type FileEdit = {file: string; kind: 'edit' | 'write'; before: string | null; after: string}

export type PromptRecord = {
  uuid: string
  sessionId: string
  timestamp: string
  text: string
  model: string | null
  cwd: string | null
  edits: FileEdit[]
  answered: boolean
}

export type Store = {root: string; consent: Consent}

export type StoredSession = {file: string; project: string; sessionId: string; prompts: PromptRecord[]}

const MACHINERY_BLOCK = /<([a-z][\w-]*)(?:\s[^>]*)?>[\s\S]*?<\/\1>\n?/g
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit']

const BlockSchema = z.looseObject({type: z.string()})

const RecordSchema = z.looseObject({
  type: z.string(),
  uuid: z.string().optional(),
  sessionId: z.string().optional(),
  timestamp: z.string().optional(),
  cwd: z.string().optional(),
  isSidechain: z.boolean().optional(),
  isMeta: z.boolean().optional(),
  isCompactSummary: z.boolean().optional(),
  message: z
    .looseObject({
      model: z.string().optional(),
      content: z.union([z.string(), z.array(z.unknown())]).optional(),
    })
    .optional(),
})

const TextBlockSchema = z.looseObject({type: z.literal('text'), text: z.string()})

const EditInputSchema = z.looseObject({
  file_path: z.string(),
  old_string: z.string().optional(),
  new_string: z.string().optional(),
  content: z.string().optional(),
  edits: z.array(z.looseObject({old_string: z.string(), new_string: z.string()})).optional(),
})

const ToolUseSchema = z.looseObject({type: z.literal('tool_use'), name: z.string(), input: z.unknown()})

type TranscriptRecord = z.infer<typeof RecordSchema>

export function openStore(root: string, consent: Consent): Store {
  return {root, consent}
}

function listFiles(directory: string): string[] {
  const entries = readdirSync(directory, {withFileTypes: true}).toSorted((left, right) =>
    left.name.localeCompare(right.name),
  )
  return entries.flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return listFiles(path)
    return entry.isFile() && entry.name.endsWith('.jsonl') ? [path] : []
  })
}

function readBlocks(record: TranscriptRecord): unknown[] {
  const content = record.message?.content
  if (content === undefined) return []
  return typeof content === 'string' ? [{type: 'text', text: content}] : content
}

function humanText(record: TranscriptRecord): string | null {
  if (record.type !== 'user' || record.isSidechain === true || record.isMeta === true) return null
  if (record.isCompactSummary === true) return null
  const blocks = readBlocks(record)
  const kinds = blocks.map((block) => BlockSchema.safeParse(block))
  if (kinds.some((kind) => kind.success && kind.data.type === 'tool_result')) return null
  const text = blocks
    .flatMap((block) => {
      const parsed = TextBlockSchema.safeParse(block)
      return parsed.success ? [parsed.data.text] : []
    })
    .join('\n')
  const spoken = text.replace(MACHINERY_BLOCK, '').trim()
  if (spoken === '' || spoken.startsWith('[Request interrupted')) return null
  return text
}

function editsFromInput(name: string, input: z.infer<typeof EditInputSchema>): FileEdit[] {
  const file = input.file_path
  if (name === 'Write') return [{file, kind: 'write', before: null, after: input.content ?? ''}]
  if (name === 'MultiEdit') {
    return (input.edits ?? []).map((edit) => ({file, kind: 'edit', before: edit.old_string, after: edit.new_string}))
  }
  return [{file, kind: 'edit', before: input.old_string ?? '', after: input.new_string ?? ''}]
}

function editsFrom(record: TranscriptRecord): FileEdit[] {
  return readBlocks(record).flatMap((block) => {
    const tool = ToolUseSchema.safeParse(block)
    if (!tool.success || !EDIT_TOOLS.includes(tool.data.name)) return []
    const input = EditInputSchema.safeParse(tool.data.input)
    return input.success ? editsFromInput(tool.data.name, input.data) : []
  })
}

function openPrompt(record: TranscriptRecord, text: string, sessionId: string): PromptRecord | null {
  if (record.uuid === undefined || record.timestamp === undefined || Number.isNaN(Date.parse(record.timestamp))) {
    return null
  }
  return {
    uuid: record.uuid,
    sessionId: record.sessionId ?? sessionId,
    timestamp: new Date(record.timestamp).toISOString(),
    text,
    model: null,
    cwd: record.cwd ?? null,
    edits: [],
    answered: false,
  }
}

function parseLine(line: string): TranscriptRecord | null {
  if (line.trim() === '') return null
  try {
    const parsed = RecordSchema.safeParse(JSON.parse(line))
    return parsed.success && parsed.data.isSidechain !== true ? parsed.data : null
  } catch {
    return null
  }
}

type Fold = {done: PromptRecord[]; open: PromptRecord | null}

function foldRecord(state: Fold, record: TranscriptRecord, sessionId: string): Fold {
  const text = humanText(record)
  if (text !== null) {
    const next = openPrompt(record, text, sessionId)
    return {done: state.open === null ? state.done : [...state.done, state.open], open: next}
  }
  if (record.type !== 'assistant' || state.open === null) return state
  const open = {
    ...state.open,
    answered: true,
    model: state.open.model ?? record.message?.model ?? null,
    edits: [...state.open.edits, ...editsFrom(record)],
  }
  return {done: state.done, open}
}

function parseTranscript(jsonl: string, sessionId: string): PromptRecord[] {
  const folded = jsonl.split('\n').reduce<Fold>(
    (state, line) => {
      const record = parseLine(line)
      return record === null ? state : foldRecord(state, record, sessionId)
    },
    {done: [], open: null},
  )
  return folded.open === null ? folded.done : [...folded.done, folded.open]
}

export function readSessions(store: Store): StoredSession[] {
  return listFiles(store.root).map((file) => {
    const sessionId = basename(file, '.jsonl')
    const project = relative(store.root, join(file, '..')) || '.'
    return {file, project, sessionId, prompts: parseTranscript(readFileSync(file, 'utf8'), sessionId)}
  })
}

export function resolvePrompt(sessions: readonly StoredSession[], ref: string): PromptRecord | null {
  const [sessionId, uuid] = ref.split('#')
  const session = sessions.find((candidate) => candidate.sessionId === sessionId)
  return session?.prompts.find((prompt) => prompt.uuid === uuid) ?? null
}
