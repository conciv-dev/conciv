import {useCallback, useState} from 'react'
import {createFileRoute, notFound} from '@tanstack/react-router'
import {CircleCheck, PenLine, RotateCcw, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {ViteReactPage} from '@/playground/pages/vite-react/vite-react-page'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  playgroundHosts,
  playgroundScripts,
} from '@/playground/playground-scripts'
import {
  INITIAL_PAGE,
  PLAYGROUND_LABELS,
  type PageEdit,
  type PageState,
  type PlaygroundProgress,
} from '@/playground/script'
import {Button} from '@/components/ui/button'
import {cn} from '@/lib/utils'
import type {z} from 'zod'
import {mountPlayground, PlaygroundCommand, playgroundReport, mayTakeFocus, type Playback} from '@/playground/shell-api'

export const Route = createFileRoute('/playground/$page/$')({
  loader: ({params}) => {
    const script = params._splat ?? ''
    if (!isPlaygroundPage(params.page) || !isPlaygroundScriptId(script)) throw notFound()
    return {script, host: playgroundHosts[params.page]}
  },
  head: () => ({meta: [{title: 'conciv playground'}, {name: 'robots', content: 'noindex'}]}),
  component: PlaygroundFrame,
})

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function freezeAnimations(host: HTMLElement, command: 'hold' | 'resume'): void {
  const animations = [...document.getAnimations(), ...(host.shadowRoot?.getAnimations() ?? [])]
  animations
    .filter((animation) => animation.playState === (command === 'hold' ? 'running' : 'paused'))
    .forEach((animation) => (command === 'hold' ? animation.pause() : animation.play()))
}

function follow(instruction: z.infer<typeof PlaygroundCommand>, playback: Playback, host: HTMLElement): void {
  if (instruction.command === 'speed') {
    playback.setSpeed(instruction.speed)
    return
  }
  if (instruction.command === 'start') {
    playback.start(instruction.speed)
    return
  }
  playback[instruction.command]()
  freezeAnimations(host, instruction.command)
}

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
      {children}
      <p className={NOTE_ROW}>
        <Icon aria-hidden="true" className={cn('size-3.25 shrink-0', iconClass)} />
        <span className="truncate">{note}</span>
      </p>
    </section>
  )
}

function PlaygroundFrame() {
  const {script, host: site} = Route.useLoaderData()
  const {notes, labels = PLAYGROUND_LABELS} = playgroundScripts[script]
  const [page, setPage] = useState<PageState>(INITIAL_PAGE)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const count = useCallback(() => setPage((current) => ({...current, count: current.count + 1})), [])
  const mount = useCallback(
    (host: HTMLDivElement | null) => {
      if (host === null) return
      const listening = new AbortController()
      const playground = mountPlayground({
        host,
        script,
        editPage: (edit: PageEdit) => setPage((current) => ({...current, ...edit})),
        onProgress: (progress: PlaygroundProgress) =>
          window.parent.postMessage(playgroundReport({progress}), location.origin),
        onReady: () => window.parent.postMessage(playgroundReport({ready: true}), location.origin),
        onFailure: (error) => setFailure(describeFailure(error)),
        mayTakeFocus,
      })
      window.addEventListener(
        'message',
        (event: MessageEvent<unknown>) => {
          if (event.source !== window.parent || event.origin !== location.origin) return
          const parsed = PlaygroundCommand.safeParse(event.data)
          const playback = playground.playback()
          if (!parsed.success || playback === undefined) return
          follow(parsed.data, playback, host)
        },
        {signal: listening.signal},
      )
      return () => {
        listening.abort()
        playground.stop()
      }
    },
    [script],
  )
  return (
    <div className="grid h-svh grid-cols-[minmax(0,1fr)_380px] gap-px overflow-clip bg-border max-[700px]:grid-cols-1">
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
        <div className={CONTENT_BOX}>
          <div className="h-[125%] [zoom:0.8]">
            <ViteReactPage page={page} onCount={count} />
          </div>
        </div>
      </Pane>
      <Pane
        label={<span>conciv panel</span>}
        aside={labels.session}
        note={notes.panel}
        icon={CircleCheck}
        iconClass="text-(--od-pass)"
      >
        <div className={CONTENT_BOX}>
          {failure === undefined && <div ref={mount} className="absolute inset-0 [contain:layout]" />}
        </div>
      </Pane>
      {failure !== undefined && (
        <div className="fixed inset-0 flex items-center justify-center bg-fd-background/80 p-4">
          <div
            role="alert"
            className="flex max-w-md flex-col items-start gap-3 rounded-xl border bg-fd-card p-4 text-sm"
          >
            <p className="font-medium text-fd-foreground">The playground did not start.</p>
            <p className="text-fd-muted-foreground">{failure}</p>
            <Button type="button" variant="outline" onClick={() => location.reload()}>
              <RotateCcw aria-hidden="true" />
              Try again
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
