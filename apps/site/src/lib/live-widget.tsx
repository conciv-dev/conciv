import {useCallback} from 'react'
import {useRouter} from '@tanstack/react-router'
import {mountLiveWidget} from '@/lib/mount-live-widget'

const DOCS_DEMO_HOST = 'pointer-events-none fixed inset-0 z-2147483000'

function DocsDemo() {
  const start = useCallback((host: HTMLDivElement | null) => {
    if (host === null) return
    const leaving = new AbortController()
    import('@/demos/start-docs-demo')
      .then(({startDocsDemo}) => startDocsDemo(host, leaving.signal))
      .catch((error: unknown) => {
        if (!leaving.signal.aborted) console.error('conciv docs demo did not start', error)
      })
    return () => leaving.abort()
  }, [])
  return <div ref={start} className={DOCS_DEMO_HOST} />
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
