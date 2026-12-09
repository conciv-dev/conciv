import {mountPlayground} from '@/playground/shell-api'

export function mountDocsDemo(host: HTMLElement): () => void {
  return mountPlayground({
    host,
    script: 'docs/ask',
    editPage: () => undefined,
    onFailure: reportError,
  }).stop
}
