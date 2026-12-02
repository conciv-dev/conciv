import {createResource, Show, Suspense, useContext, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {
  PlainTextFallbackContext,
  useMarkdown,
  type LoadedMarkdownRenderer,
  type MarkdownProps,
} from './markdown-context.js'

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

function loadRenderer(loaded: LoadedMarkdownRenderer | undefined): Promise<Renderer> {
  return import('./markdown-renderer.js').then((renderer) => {
    if (loaded) loaded.module = renderer
    return renderer
  })
}

export function preloadMarkdownRenderer(loaded: LoadedMarkdownRenderer | undefined): void {
  void loadRenderer(loaded)
}

export function warmHighlighter(loaded: LoadedMarkdownRenderer | undefined): void {
  void loadRenderer(loaded).then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  const loaded = useMarkdown()?.renderer
  const [renderer] = createResource(() => loaded?.module ?? loadRenderer(loaded))
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <Show when={renderer()}>{(ready) => <Dynamic component={ready().MarkdownRenderer} {...props} />}</Show>
    </Suspense>
  )
}
