import {createContext, lazy, onMount, Show, splitProps, Suspense, useContext, type JSX} from 'solid-js'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {makeEventListener} from '@solid-primitives/event-listener'
import {PlainTextFallbackContext} from '../../styled/markdown-context.js'
import {cva} from 'class-variance-authority'
import {cn, ClipboardCopyButton, Collapsible, TruncatedText, type ClipboardCopyLabels} from '@conciv/ui-kit-system'
import {chatKitErrors} from '@conciv/errors'
import {FOCUS_INSET} from '../../styled/classes.js'
import {FoldIndicator} from '../../styled/trace/trace-row.js'
import {createReaderInput} from '../../behaviors/create-reader-input.js'
import {wheelReachesEnd} from '../../behaviors/wheel-reach.js'
import {
  followsTheNewestLine,
  transitionFollow,
  type FollowEffect,
  type FollowEvent,
} from '../../behaviors/follow-newest-line-machine.js'

function loadCodeDiffView() {
  return import('./code-diff-view.js')
}

const CodeView = lazy(() => loadCodeDiffView().then((view) => ({default: view.CodeView})))

const CodeStreamView = lazy(() => loadCodeDiffView().then((view) => ({default: view.CodeStreamView})))

const FileDiffView = lazy(() => loadCodeDiffView().then((view) => ({default: view.FileDiffView})))

export function preloadCodeViews(): void {
  void CodeView.preload()
  void CodeStreamView.preload()
  void FileDiffView.preload()
}

function PlainCode(props: {class: string; text: string}): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  return (
    <Show when={plainText}>
      <pre class={cn(props.class, 'whitespace-pre-wrap')}>{props.text}</pre>
    </Show>
  )
}

export const SUNKEN_SURFACE = 'bg-sunken border border-base rounded-sm'

const PAINTLESS_HIGHLIGHT = '[--shiki-background:transparent]'

const NO_GAPS = '[--diffs-gap-block:0rem] [--diffs-gap-inline:0rem]'
const HEADED_GAP = '[--diffs-gap-block:0.5rem]'

const BOX_BASE =
  'relative block w-full min-w-0 overflow-hidden border rounded-sm has-[>[data-code-corner]]:flex has-[>[data-code-corner]]:flex-row-reverse has-[>[data-code-corner]]:[--py:calc(var(--spacing)*1.5)] has-[>[data-code-corner]]:py-$py'
const BOX = `${BOX_BASE} bg-sunken`
const BOX_FOLD = BOX_BASE
const BOX_TONE: Record<CodeBlockTone, string> = {
  normal: 'border-base',
  error: 'border-transparent',
}
const VIEWPORT = `relative flex-1 min-w-0 overflow-hidden ${NO_GAPS} peer-data-[code-header]:[--diffs-gap-block:0.5rem] peer-data-[code-header]:[--diffs-gap-inline:0.5rem]`
const VIEWPORT_UNDER_HEADER =
  'relative min-w-0 overflow-hidden [--diffs-gap-block:0.5rem] [--diffs-gap-inline:0.5rem] border-t border-base'
const CORNER_ACTIONS =
  'flex flex-none items-center justify-center gap-0.5 [--size:calc(1lh+var(--py))] h-$size min-w-$size [margin-block:calc((1lh-var(--size))/2)] [margin-inline-end:calc(var(--py)+(1lh-var(--size))/2)]'
const HEADER_ACTIONS = 'flex flex-none items-center gap-0.5'
const ACTION_BUTTON = 'shrink-0'
const CORNER_BUTTON = `${ACTION_BUTTON} size-full`
const HEADER_ROW_FOLD = 'peer box-border flex items-center min-w-0 pad-optical-1.5 text-xs leading-4'
const HEADER_ROW = `${HEADER_ROW_FOLD} border-b border-base`
const HEADER_TEXT: Record<CodeBlockTone, string> = {
  normal: 'text-cap-box flex-1 min-w-0 text-xs leading-4 font-mono color-muted',
  error: 'text-cap-box flex-1 min-w-0 text-xs leading-4 font-mono color-error',
}
const TITLE_ROW = 'flex flex-1 min-w-0 items-center gap-1.5 color-faint'
const TITLE_TRIGGER = `group/row ${TITLE_ROW} self-stretch text-start cursor-pointer select-none ${FOCUS_INSET}`
const CODE_CONTENT = `block w-full min-w-0 ${PAINTLESS_HIGHLIGHT} font-mono`
const STANDALONE_LINE = `overflow-auto whitespace-nowrap ${NO_GAPS}`

const TEXT_SIZE = {
  xs: 'text-xs leading-chat-gutter',
  sm: 'text-sm leading-5',
}

const CAP: Record<'headed' | 'plain', Record<Exclude<HeightCap, 'none'>, string>> = {
  headed: {result: 'max-h-[calc(2.5rem+11lh)]', log: 'max-h-[calc(2.5rem+17lh)]'},
  plain: {result: 'max-h-11lh', log: 'max-h-17lh'},
}

const CAP_LINES: Record<Exclude<HeightCap, 'none'>, number> = {result: 11, log: 17}

const LINE_COUNT = 'shrink-0 font-mono text-xs leading-4 tabular-nums'

type CodeBlockTone = 'normal' | 'error'

type CodeSize = 'xs' | 'sm'

type HeightCap = 'result' | 'log' | 'none'

type CodeFile = {name: string; lang?: string; contents: string}

const diffBlock = cva(`block w-full min-w-0 ${PAINTLESS_HIGHLIGHT} ${HEADED_GAP} font-mono`, {
  variants: {size: TEXT_SIZE},
  defaultVariants: {size: 'xs'},
})

type CodeBlockContextValue = {
  label: () => string
  text: () => string
  tone: () => CodeBlockTone
  size: () => CodeSize
  cap: () => HeightCap
  collapsed: () => boolean
}

const CodeBlockContext = createContext<CodeBlockContextValue>()

const HeaderPlacement = createContext(false)

function useCodeBlock(): CodeBlockContextValue {
  const block = useContext(CodeBlockContext)
  if (!block) throw chatKitErrors.CODE_BLOCK_OUTSIDE()
  return block
}

export type CodeBlockProps = {
  text: string
  label: string
  maxHeight?: HeightCap
  tone?: CodeBlockTone
  size?: CodeSize
  collapsed?: boolean
  class?: string
  children: JSX.Element
}

export function CodeBlock(props: CodeBlockProps): JSX.Element {
  const [local] = splitProps(props, ['text', 'label', 'maxHeight', 'tone', 'size', 'collapsed', 'class', 'children'])
  const cap = (): HeightCap => local.maxHeight ?? 'result'
  const block: CodeBlockContextValue = {
    label: () => local.label,
    text: () => local.text,
    tone: () => local.tone ?? 'normal',
    size: () => local.size ?? 'xs',
    cap,
    collapsed: () => local.collapsed === true,
  }
  const boxClass = () =>
    cn(block.collapsed() ? BOX_FOLD : BOX, BOX_TONE[block.tone()], TEXT_SIZE[block.size()], local.class)
  return (
    <CodeBlockContext.Provider value={block}>
      <Show
        when={block.collapsed()}
        fallback={
          <div class={boxClass()} role="group" aria-label={local.label} data-code-surface="" data-agent-hidden="">
            {local.children}
          </div>
        }
      >
        <Collapsible.Root
          class={boxClass()}
          role="group"
          aria-label={local.label}
          data-code-surface=""
          data-agent-hidden=""
        >
          {local.children}
        </Collapsible.Root>
      </Show>
    </CodeBlockContext.Provider>
  )
}

export function CodeBlockHeader(props: {children: JSX.Element}): JSX.Element {
  const block = useCodeBlock()
  return (
    <HeaderPlacement.Provider value={true}>
      <div class={block.collapsed() ? HEADER_ROW_FOLD : HEADER_ROW} data-code-header="">
        {props.children}
      </div>
    </HeaderPlacement.Provider>
  )
}

export function CodeBlockTitle(props: {icon?: JSX.Element; children: string}): JSX.Element {
  const block = useCodeBlock()
  const lines = () => block.text().replace(/\n$/, '').split('\n').length
  const overCap = () => {
    const cap = block.cap()
    return cap !== 'none' && lines() > CAP_LINES[cap]
  }
  return (
    <Show
      when={block.collapsed()}
      fallback={
        <span class={TITLE_ROW}>
          {props.icon}
          <TruncatedText class={HEADER_TEXT[block.tone()]} text={props.children} />
          <Show when={overCap()}>
            <span class={LINE_COUNT}>
              <span class="color-primary">{lines()}</span> lines
            </span>
          </Show>
        </span>
      }
    >
      <Collapsible.Trigger class={TITLE_TRIGGER}>
        {props.icon}
        <TruncatedText class={HEADER_TEXT[block.tone()]} text={props.children} />
        <FoldIndicator />
      </Collapsible.Trigger>
    </Show>
  )
}

export function CodeBlockActions(props: {children?: JSX.Element}): JSX.Element {
  const inHeader = useContext(HeaderPlacement)
  return (
    <div class={inHeader ? HEADER_ACTIONS : CORNER_ACTIONS} data-code-corner={inHeader ? undefined : ''}>
      {props.children}
    </div>
  )
}

export function CodeBlockCopyButton(props: {
  labels?: Partial<ClipboardCopyLabels>
  resetMs?: number
  writeText?: (text: string) => Promise<void>
}): JSX.Element {
  const block = useCodeBlock()
  const inHeader = useContext(HeaderPlacement)
  return (
    <ClipboardCopyButton
      text={block.text()}
      size="icon-xs"
      class={inHeader ? ACTION_BUTTON : CORNER_BUTTON}
      labels={props.labels}
      resetMs={props.resetMs}
      writeText={props.writeText}
    />
  )
}

function followNewestLine(view: {scroller: HTMLElement; content: HTMLElement; live: () => boolean}): void {
  const {scroller, content} = view
  let follow = followsTheNewestLine
  const distanceFromEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
  const show = (effect: FollowEffect): void => {
    if (effect.type === 'show-the-newest-line') scroller.scrollTop = scroller.scrollHeight
  }
  const dispatch = (event: FollowEvent): void => {
    const next = transitionFollow(follow, event)
    follow = next.state
    next.effects.forEach(show)
  }
  const readInput = (event: Event): FollowEvent =>
    event instanceof KeyboardEvent
      ? {type: 'key-pressed', key: event.key, shift: event.shiftKey, distanceFromEnd: distanceFromEnd()}
      : {type: 'reader-took-it'}
  createReaderInput(() => scroller, {
    onInput: (event) => dispatch(readInput(event)),
    onWheel: (event, element) => {
      if (wheelReachesEnd(event, element)) dispatch({type: 'wheel-reached-the-end'})
    },
  })
  createResizeObserver(
    () => (view.live() ? content : []),
    () => dispatch({type: 'lines-arrived'}),
  )
  makeEventListener(scroller, 'scroll', () => dispatch({type: 'scrolled', distanceFromEnd: distanceFromEnd()}), {
    passive: true,
  })
}

export function CodeBlockViewport(props: {headed?: boolean; live?: boolean; children: JSX.Element}): JSX.Element {
  const block = useCodeBlock()
  const base = () => (block.collapsed() ? VIEWPORT_UNDER_HEADER : VIEWPORT)
  const scrollViewport = (cap: Exclude<HeightCap, 'none'>) => {
    let scroller: HTMLDivElement | undefined
    let content: HTMLDivElement | undefined
    onMount(() => {
      if (props.live !== true || scroller === undefined || content === undefined) return
      followNewestLine({scroller, content, live: () => props.live === true})
    })
    return (
      <div class={base()}>
        <div
          ref={(element) => (scroller = element)}
          class={`${CAP[props.headed === true ? 'headed' : 'plain'][cap]} w-full overflow-y-auto ${FOCUS_INSET}`}
          role="group"
          tabIndex={0}
          aria-label={`${block.label()} code`}
          data-code-viewport=""
        >
          <div ref={(element) => (content = element)}>{props.children}</div>
        </div>
      </div>
    )
  }
  const viewport = () => {
    const cap = block.cap()
    return cap === 'none' ? (
      <div class={base()} data-code-viewport="">
        {props.children}
      </div>
    ) : (
      scrollViewport(cap)
    )
  }
  return (
    <Show when={block.collapsed()} fallback={viewport()}>
      <Collapsible.Content>{viewport()}</Collapsible.Content>
    </Show>
  )
}

function HighlightedCode(props: {class: string; file: CodeFile; wrap: boolean; lineNumbers: boolean}): JSX.Element {
  return (
    <Suspense fallback={<PlainCode class={props.class} text={props.file.contents} />}>
      <CodeView class={props.class} file={props.file} wrap={props.wrap} lineNumbers={props.lineNumbers} />
    </Suspense>
  )
}

export function CodeBlockContent(props: {file: CodeFile; wrap?: boolean; lineNumbers?: boolean}): JSX.Element {
  const block = useContext(CodeBlockContext)
  return (
    <Show
      when={block}
      fallback={
        <HighlightedCode
          class={`${CODE_CONTENT}  ${TEXT_SIZE.xs}  ${STANDALONE_LINE}`}
          file={props.file}
          wrap={props.wrap ?? true}
          lineNumbers={props.lineNumbers ?? false}
        />
      }
    >
      {(current) => (
        <CodeBlockViewport>
          <HighlightedCode
            class={`${CODE_CONTENT}  ${TEXT_SIZE[current().size()]}`}
            file={props.file}
            wrap={props.wrap ?? true}
            lineNumbers={props.lineNumbers ?? false}
          />
        </CodeBlockViewport>
      )}
    </Show>
  )
}

export function CodeBlockStream(props: {file: CodeFile; streaming: boolean}): JSX.Element {
  const block = useCodeBlock()
  const contentClass = () => `${CODE_CONTENT} ${TEXT_SIZE[block.size()]}`
  return (
    <CodeBlockViewport live={props.streaming}>
      <Show
        when={props.streaming}
        fallback={<HighlightedCode class={contentClass()} file={props.file} wrap lineNumbers={false} />}
      >
        <Suspense fallback={<PlainCode class={contentClass()} text={props.file.contents} />}>
          <CodeStreamView class={contentClass()} file={props.file} />
        </Suspense>
      </Show>
    </CodeBlockViewport>
  )
}

export function diffBlockClass(size: CodeSize = 'xs', class_?: string): string {
  return `${diffBlock({size})} max-h-xs overflow-auto ${SUNKEN_SURFACE} ${class_ ?? ''}`
}

export function DiffBlock(props: {
  file: {name: string; before: string; after: string; lang?: string}
  size?: CodeSize
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['file', 'size', 'class'])
  const oldFile = (): CodeFile => ({name: local.file.name, contents: local.file.before, lang: local.file.lang})
  const newFile = (): CodeFile => ({name: local.file.name, contents: local.file.after, lang: local.file.lang})
  return (
    <CodeBlock label={local.file.name} text={local.file.after} maxHeight="log" size={local.size} class={local.class}>
      <CodeBlockViewport headed>
        <Suspense fallback={<PlainCode class={diffBlock({size: local.size ?? 'xs'})} text={local.file.after} />}>
          <FileDiffView
            class={diffBlock({size: local.size ?? 'xs'})}
            oldFile={oldFile()}
            newFile={newFile()}
            headerMetadata={
              <HeaderPlacement.Provider value={true}>
                <CodeBlockActions>
                  <CodeBlockCopyButton />
                </CodeBlockActions>
              </HeaderPlacement.Provider>
            }
          />
        </Suspense>
      </CodeBlockViewport>
    </CodeBlock>
  )
}
