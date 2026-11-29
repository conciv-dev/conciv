import {createMemo, createResource, lazy, Suspense, useContext, type JSX} from 'solid-js'
import {loadMermaid, PlainTextFallbackContext, type MarkdownProps} from './markdown-context.js'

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

export function preloadMarkdownRenderer(): void {
  void MarkdownRenderer.preload()
}

export function warmHighlighter(): void {
  void loadRenderer().then((renderer) => renderer.warmHighlighter())
}

const MERMAID_FENCE = /^ {0,3}(?:`{3,}|~{3,})[ \t]*mermaid(?:\s|$)/im

function preloadMermaid(): Promise<boolean> {
  return loadMermaid().then(
    () => true,
    () => false,
  )
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  const opensDiagram = createMemo(
    (found: boolean) => found || (props.compact !== true && MERMAID_FENCE.test(props.content)),
    false,
  )
  createResource(() => opensDiagram() || undefined, preloadMermaid)
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <MarkdownRenderer {...props} />
    </Suspense>
  )
}
