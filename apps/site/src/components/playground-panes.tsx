import type {ReactNode} from 'react'
import {CircleCheck, PenLine, type LucideIcon} from 'lucide-react'
import {playgroundHosts, type PlaygroundPage} from '@/playground/playground-scripts'
import {cn} from 'cn'
import {PANEL} from '@internal/uno-preset/panel'

const LABEL_ROW =
  'flex h-4 items-center gap-2 overflow-hidden px-4 font-mono whitespace-nowrap text-[11px] tracking-[0.06em] text-muted-foreground uppercase'

const CONTENT_BOX = 'relative mx-4 min-h-0 flex-1 overflow-hidden rounded-lg border'

const STACKED_ROWS = 'grid-rows-[18rem_30rem]'

const CHAT_PANE_WIDTH = {'--chat-pane-width': `${PANEL.narrowWidth}px`}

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
    <section className="flex min-h-0 min-w-0 flex-col gap-2.5 bg-card pt-3">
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
  notes,
  session,
  app,
  panel,
}: {
  page: PlaygroundPage
  notes: {readonly app: string; readonly panel: string}
  session: string
  app: ReactNode
  panel: ReactNode
}) {
  const site = playgroundHosts[page]
  return (
    <div className="@container size-full">
      <div
        style={CHAT_PANE_WIDTH}
        className={cn(
          'grid size-full grid-cols-1 gap-px overflow-clip bg-border @2xl:grid-cols-[minmax(0,1fr)_var(--chat-pane-width)] @2xl:grid-rows-1',
          STACKED_ROWS,
        )}
      >
        <Pane
          label={
            <>
              <span>Your app</span>
              <span aria-hidden="true">·</span>
              <span className="truncate tracking-normal normal-case">{site.address}</span>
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
          aside={session}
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
