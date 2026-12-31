import {useCallback, useState} from 'react'
import {PlaygroundPanes} from '@/components/playground-panes'
import {createFrameWidgets} from '@/playground/frame-widgets'
import {createFileRoute, notFound} from '@tanstack/react-router'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE, type PageEdit, type PageState} from '@/playground/script'
import {isPlaygroundPage, isPlaygroundScriptId} from '@/playground/playground-scripts'

export const Route = createFileRoute('/playground/$page/$')({
  loader: ({params}) => {
    const script = params._splat ?? ''
    if (!isPlaygroundPage(params.page) || !isPlaygroundScriptId(script)) throw notFound()
    return {script, page: params.page}
  },
  head: () => ({meta: [{title: 'conciv playground'}, {name: 'robots', content: 'noindex'}]}),
  component: PlaygroundFrame,
})

function PlaygroundFrame() {
  const {script, page} = Route.useLoaderData()
  const [state, setState] = useState<PageState>(INITIAL_PAGE)
  const count = useCallback(() => setState((current) => ({...current, count: current.count + 1})), [])
  const mount = useCallback(
    (container: HTMLDivElement | null) => {
      if (container === null) return
      return createFrameWidgets({
        script,
        container,
        editPage: (edit: PageEdit) => setState((current) => ({...current, ...edit})),
        resetPage: () => setState(INITIAL_PAGE),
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
        panel={<div ref={mount} className="absolute inset-0" />}
      />
    </div>
  )
}
