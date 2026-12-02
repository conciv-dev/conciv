import {createResource, Show, Suspense, useContext, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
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

type Renderer = typeof import('./markdown-renderer.js')

const loaded: {renderer?: Renderer} = {}

function loadRenderer(): Promise<Renderer> {
  return import('./markdown-renderer.js').then((renderer) => (loaded.renderer = renderer))
}

export function preloadMarkdownRenderer(): void {
  void loadRenderer()
}

export function warmHighlighter(): void {
  void loadRenderer().then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  const [renderer] = createResource(() => loaded.renderer ?? loadRenderer())
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <Show when={renderer()}>{(ready) => <Dynamic component={ready().MarkdownRenderer} {...props} />}</Show>
    </Suspense>
  )
}
