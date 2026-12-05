import {lazy, Suspense, useContext, type JSX} from 'solid-js'
import {PlainTextFallbackContext, type MarkdownProps} from './markdown-context.js'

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

const FenceCard = lazy(() => loadRenderer().then((renderer) => ({default: renderer.FenceCard})))

export function CodeFence(props: {language: string; code: string; title?: string; collapsed?: boolean}): JSX.Element {
  return (
    <Suspense>
      <FenceCard {...props} />
    </Suspense>
  )
}

export function preloadMarkdownRenderer(): void {
  void MarkdownRenderer.preload()
}

export function warmHighlighter(): void {
  void loadRenderer().then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <MarkdownRenderer {...props} />
    </Suspense>
  )
}
