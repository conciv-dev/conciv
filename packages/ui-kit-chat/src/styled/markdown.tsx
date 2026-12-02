import {Show, Suspense, useContext, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {
  createModuleResource,
  loadModule,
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

function loadRenderer() {
  return import('./markdown-renderer.js')
}

export function preloadMarkdownRenderer(loaded: LoadedMarkdownRenderer | undefined): void {
  void loadModule(loaded, loadRenderer)
}

export function warmHighlighter(loaded: LoadedMarkdownRenderer | undefined): void {
  void loadModule(loaded, loadRenderer).then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  const renderer = createModuleResource(useMarkdown()?.renderer, loadRenderer)
  return (
    <Suspense fallback={plainText ? <div class="whitespace-pre-wrap">{props.content}</div> : undefined}>
      <Show when={renderer()}>{(ready) => <Dynamic component={ready().MarkdownRenderer} {...props} />}</Show>
    </Suspense>
  )
}
