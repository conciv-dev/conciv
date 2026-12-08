import {mountPlayground} from '@/playground/shell-api'
import {log} from '@internal/log'

export function mountDocsDemo(host: HTMLElement): () => void {
  return mountPlayground({
    host,
    script: 'docs/ask',
    editPage: () => undefined,
    onFailure: (error) => log.error('conciv docs demo did not start', {cause: error}),
  }).stop
}
