import type {PlaygroundProgress} from '@/playground/script'
import {playgroundCommand, PlaygroundReport} from '@/playground/shell-api'

type FollowOptions = {
  readonly onProgress: (progress: PlaygroundProgress) => void
  readonly onReady: () => void
  readonly onFailed: (error: string) => void
}

export function followPlayground(element: HTMLIFrameElement, options: FollowOptions): () => void {
  const listening = new AbortController()
  window.addEventListener(
    'message',
    (event: MessageEvent<unknown>) => {
      if (event.source !== element.contentWindow || event.origin !== location.origin) return
      const report = PlaygroundReport.safeParse(event.data)
      if (!report.success) return
      if ('ready' in report.data) options.onReady()
      else if ('failed' in report.data) options.onFailed(report.data.error)
      else options.onProgress(report.data.progress)
    },
    {signal: listening.signal},
  )
  return () => listening.abort()
}

export function tellPlayground(
  element: HTMLIFrameElement | undefined,
  instruction: Parameters<typeof playgroundCommand>[0],
): void {
  element?.contentWindow?.postMessage(playgroundCommand(instruction), location.origin)
}
