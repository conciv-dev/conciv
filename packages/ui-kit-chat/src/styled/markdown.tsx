import {
  createContext,
  createResource,
  Show,
  Suspense,
  useContext,
  type JSX,
  type ParentProps,
  type Resource,
} from 'solid-js'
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

type RendererModule = Awaited<ReturnType<typeof loadRenderer>>

const ThreadRendererContext = createContext<Resource<RendererModule>>()

export function ThreadRendererProvider(props: ParentProps): JSX.Element {
  const [renderer] = createResource(loadRenderer)
  return <ThreadRendererContext.Provider value={renderer}>{props.children}</ThreadRendererContext.Provider>
}

export function warmHighlighter(): void {
  void loadRenderer().then((renderer) => renderer.warmHighlighter())
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const threadRenderer = useContext(ThreadRendererContext)
  const renderer = threadRenderer ?? createResource(loadRenderer)[0]
  return (
    <Suspense fallback={threadRenderer ? undefined : <div class="whitespace-pre-wrap">{props.content}</div>}>
      <Show when={renderer()} keyed>
        {(module) => <module.MarkdownRenderer {...props} />}
      </Show>
    </Suspense>
  )
}
