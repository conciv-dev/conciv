import {createMemo, createResource, lazy, Suspense, useContext, type JSX} from 'solid-js'
import {log} from 'evlog'
import {loadDiagrams, PlainTextFallbackContext, type MarkdownProps} from './markdown-context.js'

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

function preloadDiagrams(): Promise<boolean> {
  return loadDiagrams().then(
    () => true,
    (error: unknown) => {
      log.error({action: 'markdown', message: 'the diagram renderer did not preload', error})
      return false
    },
  )
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  const opensDiagram = createMemo(
    (found: boolean) => found || (props.compact !== true && MERMAID_FENCE.test(props.content)),
    false,
  )
  createResource(() => opensDiagram() || undefined, preloadDiagrams)
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <MarkdownRenderer {...props} />
    </Suspense>
  )
}
