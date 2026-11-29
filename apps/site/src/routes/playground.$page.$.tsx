import {useCallback, useState} from 'react'
import {createFileRoute, notFound} from '@tanstack/react-router'
import {RotateCcw} from 'lucide-react'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {isPlaygroundPage, isPlaygroundScriptId} from '@/playground/playground-scripts'
import {PlaygroundPanes} from '@/components/playground-panes'
import {INITIAL_PAGE, type PageEdit, type PageState} from '@/playground/script'
import {Button} from '@/components/ui/button'
import {createFrameWidgets} from '@/playground/frame-widgets'

export const Route = createFileRoute('/playground/$page/$')({
  loader: ({params}) => {
    const script = params._splat ?? ''
    if (!isPlaygroundPage(params.page) || !isPlaygroundScriptId(script)) throw notFound()
    return {script, page: params.page}
  },
  head: () => ({meta: [{title: 'conciv playground'}, {name: 'robots', content: 'noindex'}]}),
  component: PlaygroundFrame,
})

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function PlaygroundFrame() {
  const {script, page} = Route.useLoaderData()
  const [state, setState] = useState<PageState>(INITIAL_PAGE)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const count = useCallback(() => setState((current) => ({...current, count: current.count + 1})), [])
  const mount = useCallback(
    (container: HTMLDivElement | null) => {
      if (container === null) return
      return createFrameWidgets({
        script,
        container,
        editPage: (edit: PageEdit) => setState((current) => ({...current, ...edit})),
        resetPage: () => setState(INITIAL_PAGE),
        onFailure: (error) => setFailure(describeFailure(error)),
      })
    },
    [script],
  )
  return (
    <div className="h-svh">
      <PlaygroundPanes
        page={page}
        script={script}
        app={<App page={state} onCount={count} />}
        panel={failure === undefined && <div ref={mount} className="absolute inset-0" />}
      />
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
