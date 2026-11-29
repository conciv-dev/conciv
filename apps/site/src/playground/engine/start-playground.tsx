import {createRoot} from 'react-dom/client'
import {ConcivWidget} from '@conciv/react'
import type {StartPlayground} from '../shell-api'
import {createPlaygroundRun} from './playground-run'

function readWidgetRoot(host: HTMLElement): ShadowRoot | undefined {
  return host.querySelector('[data-conciv-root]')?.shadowRoot ?? undefined
}

function widgetRoot(host: HTMLElement, signal: AbortSignal): Promise<ShadowRoot> {
  const mounted = Promise.withResolvers<ShadowRoot>()
  const observer = new MutationObserver(() => {
    const root = readWidgetRoot(host)
    if (root === undefined) return
    observer.disconnect()
    mounted.resolve(root)
  })
  observer.observe(host, {childList: true, subtree: true})
  signal.addEventListener('abort', () => observer.disconnect(), {once: true})
  return mounted.promise
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function settled(root: ShadowRoot): Promise<void> {
  await nextFrame()
  const finite = root
    .getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY)
  await Promise.allSettled(finite.map((animation) => animation.finished))
}

export const startPlayground: StartPlayground = (options) => {
  const lifetime = new AbortController()
  const mounted = widgetRoot(options.host, lifetime.signal)
  const run = createPlaygroundRun({...options, page: () => document})
  const root = createRoot(options.host)
  root.render(<ConcivWidget engine={run.engine} history={run.history} plugins={run.plugins} settings={run.settings} />)
  run.ready
    .then(() => mounted)
    .then(settled)
    .then(() => options.onReady?.())
    .catch((error: unknown) => console.error('[playground] the widget did not get ready', error))
  return {
    stop: () => {
      lifetime.abort()
      root.unmount()
      run.stop()
    },
    hold: run.hold,
    resume: run.resume,
    setSpeed: run.setSpeed,
    start: run.start,
  }
}
