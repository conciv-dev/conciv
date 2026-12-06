import {Pause, Play, RotateCcw, type LucideIcon} from 'lucide-react'
import {Fragment, type ReactNode} from 'react'
import {Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbSeparator} from '@/components/ui/breadcrumb'
import {Button} from '@/components/ui/button'
import {Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle} from '@/components/ui/card'
import {cn} from 'cn'
import type {SequenceControls} from '@/lib/use-timed-sequence'

const LABEL = 'font-mono text-[11px] tracking-[0.06em] uppercase'

export const FRAME_BUTTON =
  'text-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground dark:hover:bg-fd-accent dark:hover:text-fd-accent-foreground'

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
  readonly stages?: readonly string[]
  readonly stage?: number
  readonly caption?: ReactNode
  readonly children: ReactNode
}

const STAGE_CLASS = {
  passed: 'text-foreground',
  current: 'text-primary',
  future: 'text-muted-foreground',
} as const

function readStatusTone(done: boolean, playing: boolean): string {
  if (done) return 'text-primary'
  return playing ? 'text-(--od-run)' : 'text-muted-foreground'
}

function canPause({started, ended}: SequenceControls): boolean {
  return started && ended !== true
}

function readStage(index: number, stage: number): keyof typeof STAGE_CLASS {
  if (index === stage - 1) return 'current'
  return index < stage ? 'passed' : 'future'
}

function DemoStages({stages, stage}: {stages: readonly string[]; stage: number}) {
  return (
    <Breadcrumb aria-label="Steps" className="sm:shrink-0">
      <BreadcrumbList className={cn(LABEL, 'gap-x-2 gap-y-1')}>
        {stages.map((label, index) => {
          const state = readStage(index, stage)
          return (
            <Fragment key={index}>
              {index > 0 && <BreadcrumbSeparator className="flex items-center text-muted-foreground" />}
              <BreadcrumbItem>
                <span
                  aria-current={state === 'current' ? 'step' : undefined}
                  className={cn('transition-colors duration-300', STAGE_CLASS[state])}
                >
                  {label}
                </span>
              </BreadcrumbItem>
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function DemoPane({
  label,
  aside,
  shown = true,
  children,
}: {
  label: string
  aside?: ReactNode
  shown?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 bg-card px-4 py-3">
      <div className={cn(LABEL, 'flex items-center gap-2 text-muted-foreground')}>
        <span>{label}</span>
        {aside !== undefined && (
          <span className={cn('ms-auto transition-opacity duration-300', shown ? 'opacity-100' : 'opacity-0')}>
            {aside}
          </span>
        )}
      </div>
      {children}
    </div>
  )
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
  stages,
  stage = 0,
  caption,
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
            disabled={!canPause(sequence)}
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
      {stages !== undefined && (
        <CardFooter className="min-h-11 gap-4 bg-transparent px-4 py-2">
          <DemoStages stages={stages} stage={stage} />
          {caption !== undefined && (
            <span className="ms-auto min-w-0 text-right text-xs text-pretty text-muted-foreground max-sm:hidden">
              {caption}
            </span>
          )}
        </CardFooter>
      )}
    </Card>
  )
}
