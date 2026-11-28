'use client'

import {Pause, Play, RotateCcw, type LucideIcon} from 'lucide-react'
import {Fragment, type ReactNode} from 'react'
import {Badge} from '@/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import {Button} from '@/components/ui/button'
import {Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle} from '@/components/ui/card'
import {cn} from '@/lib/utils'
import type {SequenceControls} from '@/lib/use-timed-sequence'

const LABEL = 'font-mono text-[11px] tracking-[0.06em] uppercase'

type DemoFrameProps = {
  readonly title: string
  readonly icon: LucideIcon
  readonly status: string
  readonly done: boolean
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

function DemoStages({stages, stage}: {stages: readonly string[]; stage: number}) {
  return (
    <Breadcrumb aria-label="Stages">
      <BreadcrumbList className={cn(LABEL, 'gap-1.5 text-[11px]')}>
        {stages.map((label, index) => {
          const reached = stage > index
          const className = cn(
            'transition-colors duration-300',
            !reached && 'text-muted-foreground',
            reached && index < stages.length - 1 && 'text-foreground',
            reached && index === stages.length - 1 && 'text-primary',
          )
          return (
            <Fragment key={index}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {stage === index + 1 ? (
                  <BreadcrumbPage className={className}>{label}</BreadcrumbPage>
                ) : (
                  <span className={className}>{label}</span>
                )}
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
      className={cn('not-prose my-8 gap-0 py-0', className)}
    >
      <CardHeader className="flex items-center gap-2 border-b py-2">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <CardTitle className="shrink-0">{title}</CardTitle>
        <span
          aria-live="polite"
          className={cn(
            LABEL,
            'truncate transition-colors duration-300',
            done ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {status}
        </span>
        <CardAction className="ms-auto flex items-center gap-1 self-center">
          {counter !== undefined && (
            <Badge variant="outline" className="me-1 tabular-nums max-sm:hidden">
              {counter.label === undefined ? '' : `${counter.label} `}
              {counter.current} / {counter.total}
            </Badge>
          )}
          {actions}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={sequence.paused ? 'Play animation' : 'Pause animation'}
            disabled={!sequence.started}
            onClick={sequence.toggle}
          >
            {sequence.paused ? <Play /> : <Pause />}
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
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
        <CardFooter className="gap-3 py-2.5">
          <DemoStages stages={stages} stage={stage} />
          {caption !== undefined && (
            <span className="ms-auto min-w-0 truncate text-xs text-muted-foreground max-sm:hidden">{caption}</span>
          )}
        </CardFooter>
      )}
    </Card>
  )
}
