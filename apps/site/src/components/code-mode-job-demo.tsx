import {Info, Timer} from 'lucide-react'
import type {ReactNode} from 'react'
import {Badge} from '@/components/ui/badge'
import {cn} from 'cn'
import {useTimedSequence} from '@/lib/use-timed-sequence'
import {DemoFrame, DemoPane} from './demo-frame'
import {DemoStats, type DemoStat} from './demo-stats'

type Stage = {readonly label: string; readonly hint: string; readonly detail: string}

const STAGES: readonly Stage[] = [
  {label: 'the agent writes a script', hint: 'execute_typescript', detail: 'one code card in the chat'},
  {label: 'the script runs', hint: 'external_page_*', detail: 'the turn waits for its result'},
  {label: '10 s pass', hint: 'still running', detail: 'the script becomes a background job'},
  {label: 'the chat goes on', hint: 'you keep talking', detail: 'the agent answers, the job runs on'},
  {label: 'the result arrives', hint: 'a notice', detail: 'the agent reads it in this session'},
]

const PROGRAM = [
  'const [tab] = (await external_browser_tabs_list({})).tabs',
  'let refunds = 0',
  'for (let page = 1; page <= 6; page++) {',
  "  if (page > 1) await external_page_click({tabId: tab.id, selector: '.next'})",
  "  refunds += (await external_page_query({tabId: tab.id, selector: '.refund'})).count",
  '}',
  'return refunds',
]

const WRITES = 0
const HANDS_OFF = 2
const GOES_ON = 3
const ARRIVES = 4

const START_AT = 250
const STAGE_DELAY = 1100
const LINES_PRELUDE = 450
const LINE_INTERVAL = 650
const LINES_AFTER = 550
const TAIL_HOLD = 3800

type Beat = {readonly at: number; readonly phase: number; readonly lines: number}

function buildBeats(): {beats: readonly Beat[]; total: number} {
  const beats: Beat[] = []
  let cursor = START_AT
  STAGES.forEach((_, phase) => {
    const lines = phase > WRITES ? PROGRAM.length : 0
    beats.push({at: cursor, phase, lines})
    if (phase !== WRITES) {
      cursor += STAGE_DELAY
      return
    }
    for (const line of PROGRAM.keys())
      beats.push({at: cursor + LINES_PRELUDE + line * LINE_INTERVAL, phase, lines: line + 1})
    cursor += LINES_PRELUDE + PROGRAM.length * LINE_INTERVAL + LINES_AFTER
  })
  return {beats, total: cursor + TAIL_HOLD}
}

const {beats: BEATS, total: TOTAL} = buildBeats()

const AT = BEATS.map((beat) => beat.at)

const BADGES = ['writing', 'running', 'background job', 'background job', 'completed']

const HEADLINES = ['idle', 'writing', 'running', 'handed off', 'chat goes on', 'result in the chat']

const MONO = 'font-mono text-[11px] sm:text-xs'

const JOB = ['—', 'running', 'background', 'background', 'completed']

function readStats(phase: number, lines: number): readonly DemoStat[] {
  return [
    {label: 'Script lines', value: {text: String(lines), tone: 'count', total: PROGRAM.length}},
    {label: 'Job', value: {text: JOB[Math.max(phase, 0)] ?? '—', tone: 'step'}},
    {label: 'Messages', value: {text: String(phase >= GOES_ON ? 2 : Math.min(phase + 1, 1)), tone: 'count'}},
    {label: 'Refunds', value: phase >= ARRIVES ? {text: '14', tone: 'pass'} : {text: '—', tone: 'plain'}},
  ]
}

function readBeat(fired: number): {phase: number; lines: number} {
  return BEATS[fired - 1] ?? {phase: -1, lines: 0}
}

function StageRail({phase}: {phase: number}) {
  return (
    <ol className="relative flex flex-col gap-3.5 px-4 py-6 sm:px-6 sm:py-7">
      {STAGES.map((stage, index) => {
        const reached = phase >= index
        const active = phase === index
        return (
          <li
            key={stage.label}
            aria-current={active ? 'step' : undefined}
            className="relative flex items-start gap-3 sm:gap-4"
          >
            {index < STAGES.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute top-4 bottom-[-22px] left-2.5 w-px -translate-x-1/2 transition-colors duration-500',
                  phase >= index + 1 ? 'bg-primary/70' : 'bg-border',
                )}
              />
            )}
            <span className="relative mt-0.5 flex size-5 shrink-0 items-center justify-center">
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inline-flex size-3 animate-ping rounded-full bg-primary/40"
                />
              )}
              <span
                className={cn(
                  'relative z-10 size-2 rounded-full transition-all duration-300',
                  active && 'bg-primary shadow-[0_0_8px_var(--color-primary)]',
                  reached && !active && 'bg-primary/60',
                  !reached && 'bg-border',
                )}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span
                  className={cn(
                    'font-mono text-xs transition-colors duration-300 sm:text-sm',
                    reached ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {stage.label}
                </span>
                <span
                  className={cn(
                    'font-mono text-[10px] transition-colors duration-300 sm:text-[11px]',
                    reached ? 'text-muted-foreground' : 'text-muted-foreground/60',
                  )}
                >
                  {stage.hint}
                </span>
              </span>
              <span
                className={cn(
                  'block font-mono text-[10px] leading-relaxed text-muted-foreground transition-opacity duration-500 sm:text-[11px]',
                  reached ? 'opacity-100' : 'opacity-0',
                )}
              >
                {stage.detail}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function Shown({
  when,
  children,
  className,
  dim = false,
}: {
  when: boolean
  children: ReactNode
  className?: string
  dim?: boolean
}) {
  return (
    <div className={cn('transition-opacity duration-500', !when && (dim ? 'opacity-30' : 'opacity-0'), className)}>
      {children}
    </div>
  )
}

function Message({from, children}: {from: 'you' | 'agent'; children: ReactNode}) {
  return (
    <p
      className={cn('text-sm text-pretty', from === 'you' ? 'ms-8 rounded-lg bg-muted px-3 py-1.5' : 'text-foreground')}
    >
      {children}
    </p>
  )
}

function CodeCard({phase, lines}: {phase: number; lines: number}) {
  const background = phase >= HANDS_OFF
  const done = phase >= ARRIVES
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className={cn(MONO, 'text-muted-foreground')}>execute_typescript</span>
        <Badge
          variant="outline"
          className={cn(
            'ms-auto transition-colors duration-300',
            done && 'border-(--od-pass)/40 text-(--od-pass)',
            background && !done && 'border-transparent bg-accent text-accent-foreground',
            !background && 'text-muted-foreground',
          )}
        >
          {BADGES[Math.max(phase, 0)]}
        </Badge>
      </div>
      <pre className="font-mono text-[10px] leading-relaxed whitespace-pre-wrap sm:text-[11px]">
        <code>
          {PROGRAM.map((line, index) => (
            <span
              key={line}
              className={cn(
                'block ps-[4ch] -indent-[4ch] transition-all duration-400',
                lines > index ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0',
              )}
            >
              {line}
            </span>
          ))}
        </code>
      </pre>
      <Shown when={background && !done} className={cn(MONO, 'border-t pt-2 text-muted-foreground')}>
        Script cm_1 is still running; its result will arrive in this session.
      </Shown>
    </div>
  )
}

function ChatPane({phase, lines}: {phase: number; lines: number}) {
  return (
    <DemoPane label="The chat" aside="session" shown={phase >= 0}>
      <div className="flex flex-col gap-2.5">
        <Shown when={phase >= 0}>
          <Message from="you">Count the refunds on all six pages of the orders table.</Message>
        </Shown>
        <Shown when={phase >= 0}>
          <CodeCard phase={phase} lines={lines} />
        </Shown>
        <Shown when={phase >= GOES_ON} dim={phase >= 0} className="flex flex-col gap-2">
          <Message from="you">While that runs: what does the Refund button do?</Message>
          <Message from="agent">It opens the refund dialog for the selected order.</Message>
        </Shown>
        <Shown when={phase >= ARRIVES} dim={phase >= 0} className="flex flex-col gap-2.5">
          <div
            role="note"
            aria-label="Code Mode script"
            className="flex items-center gap-2.5 text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
          >
            <span className="inline-flex items-center gap-1.25 text-[11px] font-medium tracking-[0.06em] uppercase">
              <Info aria-hidden="true" className="size-3" />
              Code Mode script
            </span>
          </div>
          <Message from="agent">14 orders on the six pages were refunded.</Message>
        </Shown>
      </div>
    </DemoPane>
  )
}

export function CodeModeJobDemo() {
  const {observe, sequence} = useTimedSequence({at: AT, total: TOTAL})
  const {phase, lines} = readBeat(sequence.fired)
  return (
    <DemoFrame
      title="Code mode hands off to a job"
      icon={Timer}
      status={HEADLINES[phase + 1] ?? 'idle'}
      done={phase >= ARRIVES}
      sequence={sequence}
      observe={observe}
      counter={{current: Math.max(phase + 1, 0), total: STAGES.length, label: 'step'}}
    >
      <div className="grid grid-cols-1 gap-px bg-border lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="bg-card">
          <StageRail phase={phase} />
        </div>
        <ChatPane phase={phase} lines={lines} />
      </div>
      <DemoStats stats={readStats(phase, lines)} />
    </DemoFrame>
  )
}
