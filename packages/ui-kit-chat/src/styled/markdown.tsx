import CodeXml from 'lucide-solid/icons/code-xml'
import {type JSX, lazy, Suspense, useContext} from 'solid-js'
import {MARKDOWN_COMPACT_CLASS, MARKDOWN_PROSE_CLASS} from './turn-classes.js'
import {type MarkdownProps, PlainTextFallbackContext} from './markdown-context.js'
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from '../tools/styled/code-block.js'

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

type CodeFenceProps = {language: string; code: string; title?: string; collapsed?: boolean}

function FenceShell(props: CodeFenceProps): JSX.Element {
  const title = () => props.title ?? props.language
  const code = () => (props.code.endsWith('\n') ? props.code.slice(0, -1) : props.code)
  return (
    <CodeBlock label={title()} text={code()} maxHeight="log" collapsed={props.collapsed}>
      <CodeBlockHeader>
        <CodeBlockTitle icon={<CodeXml class="shrink-0" aria-hidden="true" />}>{title()}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
    </CodeBlock>
  )
}

export function CodeFence(props: CodeFenceProps): JSX.Element {
  return (
    <Suspense fallback={<FenceShell {...props} />}>
      <FenceCard {...props} />
    </Suspense>
  )
}

export function preloadMarkdownRenderer(): void {
  void MarkdownRenderer.preload()
}

export function Markdown(props: MarkdownProps): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  return (
    <Suspense
      fallback={
        plainText ? (
          <div class={`${props.compact ? MARKDOWN_COMPACT_CLASS : MARKDOWN_PROSE_CLASS} whitespace-pre-wrap`}>
            {props.content}
          </div>
        ) : undefined
      }
    >
      <MarkdownRenderer {...props} />
    </Suspense>
  )
}
