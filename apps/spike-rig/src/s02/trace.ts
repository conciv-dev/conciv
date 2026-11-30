import {z} from 'zod'
import type {Tab} from './browser.js'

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

export async function endTrace(tab: Tab): Promise<TraceEvent[]> {
  const complete = new Promise<{stream?: string}>((resolve) => tab.cdp.once('Tracing.tracingComplete', resolve))
  await tab.cdp.send('Tracing.end')
  const {stream} = await complete
  if (stream === undefined) return []
  let text = ''
  for (let reading = true; reading;) {
    const chunk = await tab.cdp.send('IO.read', {handle: stream})
    text += chunk.data
    reading = !chunk.eof
  }
  await tab.cdp.send('IO.close', {handle: stream})
  const file = TraceFileSchema.safeParse(JSON.parse(text))
  if (!file.success) return []
  const events = Array.isArray(file.data) ? file.data : file.data.traceEvents
  return events.flatMap((event) => {
    const parsed = TraceEventSchema.safeParse(event)
    return parsed.success ? [parsed.data] : []
  })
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
