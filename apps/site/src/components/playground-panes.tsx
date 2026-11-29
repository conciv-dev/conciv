import type {ReactNode} from 'react'
import {CircleCheck, PenLine, type LucideIcon} from 'lucide-react'
import {
  playgroundHosts,
  playgroundScripts,
  type PlaygroundPage,
  type PlaygroundScriptId,
} from '@/playground/playground-scripts'
import {PLAYGROUND_LABELS} from '@/playground/script'
import {cn} from '@/lib/utils'

const LABEL_ROW =
  'flex h-4 items-center gap-2 px-4 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase'

const CONTENT_BOX = 'relative mx-4 h-95 overflow-hidden rounded-lg border'

const NOTE_ROW = 'flex h-10 items-center gap-2 border-t px-4 font-mono text-[11px] text-muted-foreground'

function Pane({
  label,
  aside,
  note,
  icon: Icon,
  iconClass,
  children,
}: {
  label: ReactNode
  aside: string
  note: string
  icon: LucideIcon
  iconClass: string
  children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5 bg-card pt-3">
      <div className={LABEL_ROW}>
        {label}
        <span className="ms-auto">{aside}</span>
      </div>
      <div className={CONTENT_BOX}>{children}</div>
      <p className={NOTE_ROW}>
        <Icon aria-hidden="true" className={cn('size-3.25 shrink-0', iconClass)} />
        <span className="truncate">{note}</span>
      </p>
    </section>
  )
}

export function PlaygroundPanes({
  page,
  script,
  app,
  panel,
}: {
  page: PlaygroundPage
  script: PlaygroundScriptId
  app: ReactNode
  panel: ReactNode
}) {
  const site = playgroundHosts[page]
  const {notes, labels = PLAYGROUND_LABELS} = playgroundScripts[script]
  return (
    <div className="@container size-full">
      <div className="grid size-full grid-cols-1 gap-px overflow-clip bg-border @2xl:grid-cols-[minmax(0,1fr)_380px]">
        <Pane
          label={
            <>
              <span>Your app</span>
              <span aria-hidden="true">·</span>
              <span className="tracking-normal normal-case">{site.address}</span>
            </>
          }
          aside={site.name}
          note={notes.app}
          icon={PenLine}
          iconClass="text-primary"
        >
          <div className="h-[125%] [zoom:0.8]">{app}</div>
        </Pane>
        <Pane
          label={<span>conciv panel</span>}
          aside={labels.session}
          note={notes.panel}
          icon={CircleCheck}
          iconClass="text-(--od-pass)"
        >
          {panel}
        </Pane>
      </div>
    </div>
  )
}
