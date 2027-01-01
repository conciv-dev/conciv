import {PenLine} from 'lucide-react'
import type {CSSProperties, ReactNode} from 'react'
import {ResizableHandle, ResizablePanel, ResizablePanelGroup} from '@/components/ui/resizable'
import {
  playgroundHosts,
  type PlaygroundPage,
  type PlaygroundScriptId,
  playgroundScripts,
} from '@/playground/playground-scripts'

const LABEL_ROW =
  'flex h-8 shrink-0 items-center gap-2 px-4 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase'

const CONTENT_BOX =
  'relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto border-t [scrollbar-color:var(--color-border)_transparent]'

const NOTE_ROW = 'flex h-10 shrink-0 items-center gap-2 border-t px-4 font-mono text-[11px] text-muted-foreground'

const PANES = 'size-full grid-cols-1 grid-rows-2 gap-px overflow-clip bg-border @max-2xl:grid! @2xl:gap-0'

const SEAM =
  'hidden bg-border @2xl:block @2xl:w-0.5 data-[separator=hover]:bg-primary data-[separator=active]:bg-primary'

const APP_PANE_OVERFLOW: CSSProperties = {overflow: 'clip'}

const WIDGET_PANE_OVERFLOW: CSSProperties = {overflow: 'visible'}

const WIDGET_PANE_WIDTH = '380px'

const PANE_MINIMUM = '25%'

function AppPane({label, aside, note, children}: {label: ReactNode; aside: string; note: string; children: ReactNode}) {
  return (
    <section className="flex h-full min-w-0 flex-col bg-card">
      <div className={LABEL_ROW}>
        {label}
        <span className="ms-auto">{aside}</span>
      </div>
      <div className={CONTENT_BOX}>{children}</div>
      <p className={NOTE_ROW}>
        <PenLine aria-hidden="true" className="size-3.25 shrink-0 text-primary" />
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
  const {notes} = playgroundScripts[script]
  return (
    <div className="@container size-full">
      <ResizablePanelGroup className={PANES}>
        <ResizablePanel className="min-w-0 bg-card" minSize={PANE_MINIMUM} style={APP_PANE_OVERFLOW}>
          <AppPane
            label={
              <>
                <span>Your app</span>
                <span aria-hidden="true">·</span>
                <span className="truncate tracking-normal normal-case">{site.address}</span>
              </>
            }
            aside={site.name}
            note={notes.app}
          >
            <div className="min-h-full [zoom:0.8]">{app}</div>
          </AppPane>
        </ResizablePanel>
        <ResizableHandle className={SEAM} />
        <ResizablePanel
          className="relative min-w-0 bg-card"
          defaultSize={WIDGET_PANE_WIDTH}
          groupResizeBehavior="preserve-pixel-size"
          minSize={PANE_MINIMUM}
          style={WIDGET_PANE_OVERFLOW}
        >
          {panel}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
