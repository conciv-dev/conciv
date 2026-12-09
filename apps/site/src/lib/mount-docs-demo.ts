import {mountPlayground} from '@/playground/shell-api'
import {plainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'

export function mountDocsDemo(host: HTMLElement): () => void {
  const log = plainLog(consoleWrite({level: 'error', service: 'conciv-site'}))
  return mountPlayground({
    host,
    script: 'docs/ask',
    editPage: () => undefined,
    onFailure: (error) => log.error('conciv docs demo did not start', {cause: error}),
  }).stop
}
