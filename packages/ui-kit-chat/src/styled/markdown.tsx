import {lazy, Suspense, type JSX} from 'solid-js'
import type {MarkdownProps} from './markdown-context.js'

export {
  HighlightedText,
  MarkdownHighlightProvider,
  MarkdownProvider,
  useMarkdown,
  type MarkdownCodeAction,
  type MarkdownCodeBlock,
  type MarkdownCodeBlocks,
  type MarkdownProps,
} from './markdown-context.js'

function loadRenderer() {
  return import('./markdown-renderer.js')
}

const MarkdownRenderer = lazy(() => loadRenderer().then((renderer) => ({default: renderer.MarkdownRenderer})))

export function warmHighlighter(): void {
  void loadRenderer().then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  return (
    <Suspense fallback={<div class="whitespace-pre-wrap">{props.content}</div>}>
      <MarkdownRenderer {...props} />
    </Suspense>
  )
}
