import {MousePointerClick, ShieldCheck, SquareTerminal, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {cn} from 'cn'
import {useTimedSequence} from '@/lib/use-timed-sequence'
import {DemoFrame, DemoPane} from './demo-frame'

const HEADING = 'A small starter with room to grow.'

const TAB = 'tab_a1f66e90-cd99-46b1-a5af-a1b2fe44d54f'

const CALLS: readonly ReactNode[] = [
  <span key="ask" className="text-foreground">
    {'> What does the main heading on my open tab say?'}
  </span>,
  <span key="tabs">
    <span className="text-primary">conciv</span> list_tabs
    <span className="block ps-[2ch] break-all">{`${TAB} · localhost:3462`}</span>
  </span>,
  <span key="run">
    <span className="text-primary">conciv</span> execute_typescript
    <span className="block ps-[2ch] break-all">{`tab: ${TAB}`}</span>
    <span className="block ps-[2ch] text-foreground">{"external_page_text({selector: 'h1'})"}</span>
  </span>,
]

const CALL = 0
const CARD = 1
const ALLOW = 2
const RUNS = 3
const RESULT = 4

const CALL_AT = 200
const LINES_AT = 700
const LINE_INTERVAL = 550
const CARD_AT = LINES_AT + CALLS.length * LINE_INTERVAL + 300
const BEAT = 700
const TAIL_HOLD = 4500

const BEATS = [
  {at: CALL_AT, phase: CALL, lines: 0},
  ...CALLS.map((_, line) => ({at: LINES_AT + line * LINE_INTERVAL, phase: CALL, lines: line + 1})),
  ...[CARD, ALLOW, RUNS, RESULT].map((phase, order) => ({at: CARD_AT + order * BEAT, phase, lines: CALLS.length})),
]

const AT = BEATS.map((beat) => beat.at)

const TOTAL = CARD_AT + 3 * BEAT + TAIL_HOLD

const HEADLINES = ['idle', 'calling', 'asking in the tab', 'allowed once', 'running in the page', 'answered']

const LABEL_LAYER = '[grid-area:1/1] transition-[opacity,translate] duration-200 ease-out'

const MONO = 'font-mono text-[11px] leading-relaxed sm:text-xs'

function readBeat(fired: number): {phase: number; lines: number} {
  return BEATS[fired - 1] ?? {phase: -1, lines: 0}
}

function Shown({when, children, className}: {when: boolean; children: ReactNode; className?: string}) {
  return (
    <div className={cn('transition-opacity duration-500', when ? 'opacity-100' : 'opacity-0', className)}>
      {children}
    </div>
  )
}

function Note({icon: Icon, iconClass, children}: {icon: LucideIcon; iconClass: string; children: ReactNode}) {
  return (
    <p className="mt-auto flex items-center gap-2 border-t pt-2 font-mono text-[10px] text-muted-foreground">
      <Icon aria-hidden="true" className={cn('size-3 shrink-0', iconClass)} />
      <span>{children}</span>
    </p>
  )
}

function TerminalPane({phase, lines}: {phase: number; lines: number}) {
  return (
    <DemoPane label="Terminal" aside="claude" shown={phase >= CALL}>
      <div className={cn(MONO, 'flex flex-col gap-1.5 text-muted-foreground')}>
        {CALLS.map((line, index) => (
          <div
            key={index}
            className={cn(
              'transition-all duration-400',
              lines > index ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0',
            )}
          >
            {line}
          </div>
        ))}
        <div className="grid">
          <Shown when={phase >= CARD && phase < RESULT} className="col-start-1 row-start-1 ps-[2ch]">
            running…
          </Shown>
          <Shown when={phase >= RESULT} className="col-start-1 row-start-1 flex flex-col gap-1.5">
            <span className="ps-[2ch]">{`{"text": "${HEADING}"}`}</span>
            <span className="font-sans text-sm text-foreground">The main heading says: {HEADING}</span>
          </Shown>
        </div>
      </div>
      <Note icon={MousePointerClick} iconClass="text-primary">
        The agent never answers the card. You do, in the tab.
      </Note>
    </DemoPane>
  )
}

function PermissionCard({phase}: {phase: number}) {
  const pressed = phase >= ALLOW
  const allowed = phase >= RUNS
  return (
    <Shown
      when={phase >= CARD}
      className="flex flex-col gap-1.5 rounded-lg border border-primary/30 bg-accent/50 px-3 py-2"
    >
      <span className="font-mono text-[11px] tracking-[0.06em] text-primary uppercase">⚠ Permission</span>
      <span className={MONO}>outside-agent claude</span>
      <div className="grid h-6 items-center justify-items-start overflow-hidden">
        <span className={cn(LABEL_LAYER, 'flex gap-1.5', allowed && 'pointer-events-none -translate-y-2 opacity-0')}>
          <Button
            variant={pressed ? 'default' : 'outline'}
            size="xs"
            tabIndex={-1}
            className="transition-colors duration-300"
          >
            Allow once
          </Button>
          <Button variant="ghost" size="xs" tabIndex={-1}>
            Allow always
          </Button>
          <Button variant="ghost" size="xs" tabIndex={-1}>
            Deny
          </Button>
        </span>
        <Badge variant="outline" className={cn(LABEL_LAYER, !allowed && 'translate-y-2 opacity-0')}>
          Allowed
        </Badge>
      </div>
    </Shown>
  )
}

function TabPane({phase}: {phase: number}) {
  const running = phase >= RUNS
  return (
    <DemoPane label="The tab" aside="localhost:3462" shown={phase >= CALL}>
      <p
        className={cn(
          'rounded-md px-2 py-1 od-display text-lg leading-snug ring-2 transition-all duration-500',
          running ? 'ring-primary/60' : 'ring-transparent',
        )}
      >
        {HEADING}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-2 rounded-lg border bg-background p-2.5">
        <span className="font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase">conciv panel</span>
        <PermissionCard phase={phase} />
        <Shown when={running} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
          <span className={MONO}>execute_typescript</span>
          <Badge variant="outline" className="ms-auto text-muted-foreground">
            from claude
          </Badge>
        </Shown>
      </div>
      <Note icon={ShieldCheck} iconClass="text-(--od-pass)">
        With <code>hubAccess: &apos;project&apos;</code> the first call asks here.
      </Note>
    </DemoPane>
  )
}

export function OutsideAgentDemo() {
  const {observe, sequence} = useTimedSequence({at: AT, total: TOTAL})
  const {phase, lines} = readBeat(sequence.fired)
  return (
    <DemoFrame
      title="An outside agent drives a tab"
      icon={SquareTerminal}
      status={HEADLINES[phase + 1] ?? 'idle'}
      done={phase >= RESULT}
      sequence={sequence}
      observe={observe}
      counter={{current: Math.max(phase + 1, 0), total: 5, label: 'step'}}
    >
      <div className="grid grid-cols-1 gap-px bg-border lg:grid-cols-2">
        <TerminalPane phase={phase} lines={lines} />
        <TabPane phase={phase} />
      </div>
    </DemoFrame>
  )
}
