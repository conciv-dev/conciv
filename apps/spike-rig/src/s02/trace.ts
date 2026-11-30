import {z} from 'zod'
import type {Tab} from './browser.js'
import type {ScriptCost} from './model.js'

const EXTENSION_URL = 'chrome-extension://'
const TRACE_CATEGORIES = 'devtools.timeline'

const TraceEventSchema = z.looseObject({
  ph: z.string().optional(),
  ts: z.number().optional(),
  dur: z.number().optional(),
  pid: z.number().optional(),
  tid: z.number().optional(),
  args: z.looseObject({data: z.looseObject({url: z.string().optional()}).optional()}).optional(),
})

const TraceFileSchema = z.union([z.array(z.unknown()), z.looseObject({traceEvents: z.array(z.unknown())})])

export type TraceEvent = z.infer<typeof TraceEventSchema>

export async function startTrace(tab: Tab): Promise<void> {
  await tab.cdp.send('Tracing.start', {transferMode: 'ReturnAsStream', categories: TRACE_CATEGORIES})
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function isTimelineEvent(event: TraceEvent): boolean {
  return event.ph === 'X' && event.ts !== undefined && event.dur !== undefined
}

export function parseTrace(text: string): TraceEvent[] | null {
  const file = TraceFileSchema.safeParse(readJson(text))
  if (!file.success) return null
  const events = (Array.isArray(file.data) ? file.data : file.data.traceEvents).flatMap((event) => {
    const parsed = TraceEventSchema.safeParse(event)
    return parsed.success ? [parsed.data] : []
  })
  return events.some(isTimelineEvent) ? events : null
}

export async function endTrace(tab: Tab): Promise<TraceEvent[] | null> {
  const complete = new Promise<{stream?: string}>((resolve) => tab.cdp.once('Tracing.tracingComplete', resolve))
  await tab.cdp.send('Tracing.end')
  const {stream} = await complete
  if (stream === undefined) return null
  let text = ''
  for (let reading = true; reading;) {
    const chunk = await tab.cdp.send('IO.read', {handle: stream})
    text += chunk.data
    reading = !chunk.eof
  }
  await tab.cdp.send('IO.close', {handle: stream})
  return parseTrace(text)
}

type Interval = {start: number; end: number}

function mergedLength(intervals: readonly Interval[]): number {
  let total = 0
  let current: Interval | undefined
  for (const interval of intervals.toSorted((left, right) => left.start - right.start)) {
    if (current === undefined || interval.start > current.end) {
      if (current !== undefined) total += current.end - current.start
      current = {...interval}
    } else {
      current.end = Math.max(current.end, interval.end)
    }
  }
  return current === undefined ? total : total + current.end - current.start
}

export function extensionMainThreadMs(events: readonly TraceEvent[]): number {
  const intervals = events.flatMap((event) => {
    const url = event.args?.data?.url
    if (event.ph !== 'X' || url === undefined || !url.startsWith(EXTENSION_URL)) return []
    if (event.ts === undefined || event.dur === undefined) return []
    return [{start: event.ts, end: event.ts + event.dur}]
  })
  return mergedLength(intervals) / 1000
}

export function scriptCostFrom(events: readonly TraceEvent[] | null): ScriptCost {
  if (events === null) return {traceMissing: true, scriptMs: null}
  return {traceMissing: false, scriptMs: extensionMainThreadMs(events)}
}
