import type {PlaygroundProgress} from '@/playground/script'
import {PlaygroundReport, playgroundCommand, type PlaygroundSpeed} from '@/playground/shell-api'

const TAIL_HOLD = 3800

type FollowOptions = {
  readonly speed: () => PlaygroundSpeed
  readonly onProgress: (progress: PlaygroundProgress) => void
  readonly onLoop: () => void
}

export function followPlayground(element: HTMLIFrameElement, options: FollowOptions): () => void {
  const listening = new AbortController()
  const loop: {timer: ReturnType<typeof setTimeout> | undefined} = {timer: undefined}
  const scheduleLoop = (): void => {
    if (loop.timer !== undefined || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    loop.timer = setTimeout(options.onLoop, TAIL_HOLD)
  }
  window.addEventListener(
    'message',
    (event: MessageEvent<unknown>) => {
      if (event.source !== element.contentWindow || event.origin !== location.origin) return
      const report = PlaygroundReport.safeParse(event.data)
      if (!report.success) return
      options.onProgress(report.data.progress)
      element.contentWindow?.postMessage(playgroundCommand({command: 'speed', speed: options.speed()}), location.origin)
      if (report.data.progress.ended) scheduleLoop()
    },
    {signal: listening.signal},
  )
  return () => {
    listening.abort()
    clearTimeout(loop.timer)
  }
}
