import {Pause, Play, RotateCcw, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {Button} from '@/components/ui/button'
import {Card, CardAction, CardContent, CardHeader, CardTitle} from '@/components/ui/card'
import {cn} from 'cn'

const LABEL = 'font-mono text-[11px] tracking-[0.06em] uppercase'

export const FRAME_BUTTON =
  'text-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground dark:hover:bg-fd-accent dark:hover:text-fd-accent-foreground'

type SequenceControls = {
  readonly paused: boolean
  readonly started: boolean
  readonly toggle: () => void
  readonly restart: () => void
}

type DemoFrameProps = {
  readonly title: string
  readonly icon: LucideIcon
  readonly status: string
  readonly done: boolean
  readonly playing?: boolean
  readonly sequence: SequenceControls
  readonly observe: (element: HTMLElement | null) => (() => void) | undefined
  readonly counter?: {readonly current: number; readonly total: number; readonly label?: string}
  readonly actions?: ReactNode
  readonly className?: string
  readonly children: ReactNode
}

function readStatusTone(done: boolean, playing: boolean): string {
  if (done) return 'text-primary'
  return playing ? 'text-(--od-run)' : 'text-muted-foreground'
}

export function DemoFrame({
  title,
  icon: Icon,
  status,
  done,
  playing = false,
  sequence,
  observe,
  counter,
  actions,
  className,
  children,
}: DemoFrameProps) {
  return (
    <Card
      ref={observe}
      size="sm"
      role="figure"
      aria-label={title}
      className={cn('not-prose my-8 gap-0 rounded-xl border bg-fd-card py-0 ring-0', className)}
    >
      <CardHeader className="flex min-h-12 items-center gap-2.5 border-b py-2 ps-4 pe-3 [.border-b]:pb-2">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <CardTitle className="min-w-0 font-sans text-sm leading-snug font-medium">{title}</CardTitle>
        <span
          aria-live="polite"
          className={cn(LABEL, 'shrink-0 transition-colors duration-300', readStatusTone(done, playing))}
        >
          {status}
        </span>
        <CardAction className="ms-auto flex items-center gap-1 self-center">
          {counter !== undefined && (
            <span className={cn(LABEL, 'me-1 text-muted-foreground tabular-nums max-sm:hidden')}>
              {counter.label === undefined ? '' : `${counter.label} `}
              {counter.current} / {counter.total}
            </span>
          )}
          {actions}
          <Button
            variant="ghost"
            size="icon-xs"
            className={FRAME_BUTTON}
            aria-label={sequence.paused ? 'Play animation' : 'Pause animation'}
            disabled={!sequence.started}
            onClick={sequence.toggle}
          >
            {sequence.paused ? <Play /> : <Pause />}
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            className={FRAME_BUTTON}
            aria-label="Restart animation"
            disabled={!sequence.started}
            onClick={sequence.restart}
          >
            <RotateCcw />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{children}</CardContent>
    </Card>
  )
}
