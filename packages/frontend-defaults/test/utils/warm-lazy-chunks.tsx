import {render} from '@solidjs/testing-library'
import {Markdown} from '@conciv/ui-kit-chat'

const SAMPLE =
  '```ts\nconst warm = 1\n```\n\n```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n\n```mermaid\nnot a diagram\n```'

export default function warmLazyChunks(): Promise<void> {
  const {container, unmount} = render(() => <Markdown content={SAMPLE} />)
  const settled = () =>
    container.querySelector('[role~="graphics-document"]') !== null &&
    container.querySelector('[aria-busy="true"]') === null
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!settled()) return
      observer.disconnect()
      unmount()
      resolve()
    })
    observer.observe(container, {subtree: true, childList: true, attributes: true})
  })
}
