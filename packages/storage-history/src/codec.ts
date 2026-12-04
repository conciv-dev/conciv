import {z} from 'zod'
import {MAX_ENTRIES, emptyStack, freshState, type Stack} from './stack.js'

const PersistedSchema = z.object({
  entries: z
    .array(
      z.object({
        href: z.string(),
        state: z.object({__TSR_index: z.number().int(), key: z.string().optional()}).loose().optional(),
      }),
    )
    .min(1),
  index: z.number().int(),
})

export type Decoded = {readonly ok: true; readonly stack: Stack} | {readonly ok: false; readonly cause: unknown}

function parseJson(
  raw: string,
): {readonly ok: true; readonly value: unknown} | {readonly ok: false; readonly cause: unknown} {
  try {
    return {ok: true, value: JSON.parse(raw)}
  } catch (cause) {
    return {ok: false, cause}
  }
}

export function decodeStack(raw: string | null): Decoded {
  if (raw === null) return {ok: true, stack: emptyStack()}
  const json = parseJson(raw)
  if (!json.ok) return json
  const parsed = PersistedSchema.safeParse(json.value)
  if (!parsed.success) return {ok: false, cause: parsed.error}
  const excess = Math.max(parsed.data.entries.length - MAX_ENTRIES, 0)
  const kept = parsed.data.entries.slice(excess)
  const entries = kept.map((entry, position) => ({
    href: entry.href,
    state: entry.state ? {...entry.state, __TSR_index: position} : freshState(position),
  }))
  return {ok: true, stack: {entries, index: Math.min(Math.max(parsed.data.index - excess, 0), entries.length - 1)}}
}

export function encodeStack(stack: Stack): string {
  return JSON.stringify({entries: stack.entries, index: stack.index})
}
