import {useCallback, useState} from 'react'
import {useRouter} from '@tanstack/react-router'
import {ConcivWidget} from '@conciv/react'
import {mountLiveWidget} from '@/lib/mount-live-widget'
import {createPlaygroundRun, type PlaygroundRun} from '@/playground/engine/playground-run'

const DOCS_DEMO_HOST = 'pointer-events-none fixed inset-0 z-2147483000'

function DocsDemo() {
  const [run, setRun] = useState<PlaygroundRun | undefined>(undefined)
  const start = useCallback((host: HTMLDivElement | null) => {
    if (host === null) return
    const started = createPlaygroundRun({
      script: 'docs/ask',
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      page: () => document,
      editPage: () => undefined,
    })
    setRun(started)
    started.ready
      .then(() => started.start(1))
      .catch((error: unknown) => console.error('conciv docs demo did not start', error))
    return () => started.stop()
  }, [])
  return (
    <div ref={start} className={DOCS_DEMO_HOST}>
      {run !== undefined && (
        <ConcivWidget engine={run.engine} history={run.history} plugins={run.plugins} settings={run.settings} />
      )}
    </div>
  )
}

function SiteWidget() {
  const router = useRouter()
  const mount = useCallback(
    (host: HTMLDivElement | null) => (host === null ? undefined : mountLiveWidget({host, router})),
    [router],
  )
  return <div ref={mount} />
}

export default function LiveWidget({docs}: {docs: boolean}) {
  return docs ? <DocsDemo /> : <SiteWidget />
}
