import {createContext, Show, useContext, type JSX, type ParentProps} from 'solid-js'
import {Highlight} from '@conciv/ui-kit-system'
import type {LocalFileExists, OpenLocalFile} from '@conciv/solid-streamdown'

export type MarkdownProps = {
  content: string
  streaming?: boolean
  compact?: boolean
  highlight?: readonly string[]
}

export const PlainTextFallbackContext = createContext(true)

export const MarkdownHighlightContext = createContext<readonly string[]>([])

export const MarkdownHighlightProvider = MarkdownHighlightContext.Provider

export function HighlightedText(props: {text: string}): JSX.Element {
  const words = useContext(MarkdownHighlightContext)
  return (
    <Show when={words.length > 0} fallback={props.text}>
      <Highlight text={props.text} query={[...words]} ignoreCase matchAll exactMatch />
    </Show>
  )
}

export type MarkdownCodeBlock = {
  readonly code: string
  readonly language: string
}

type MarkdownCodeBlockMatch = {
  readonly render: ReadonlySet<string>
  readonly actions: ReadonlySet<string>
}

export type MarkdownCodeAction = {
  readonly icon: string
  readonly title: string
  run(block: MarkdownCodeBlock): void
}

export type MarkdownCodeBlocks = {
  readonly current: () => MarkdownCodeBlockMatch
  readonly render: (target: HTMLElement, block: MarkdownCodeBlock, fallback: () => void) => (() => void) | undefined
  readonly actions: (language: string) => readonly MarkdownCodeAction[]
}

type MarkdownFailure =
  | {readonly type: 'view'; readonly language: string; readonly cause: unknown}
  | {readonly type: 'highlighter'; readonly cause: unknown}

type MarkdownFailed = (failure: MarkdownFailure) => void

const MarkdownContext = createContext<{
  readonly openLocalFile?: OpenLocalFile
  readonly localFileExists?: LocalFileExists
  readonly codeBlocks?: MarkdownCodeBlocks
  readonly failed: MarkdownFailed
}>()

export function MarkdownProvider(
  props: ParentProps<{
    openLocalFile?: OpenLocalFile
    localFileExists?: LocalFileExists
    codeBlocks?: MarkdownCodeBlocks | false
    failed: MarkdownFailed
  }>,
): JSX.Element {
  const parent = useMarkdown()
  return (
    <MarkdownContext.Provider
      value={{
        get openLocalFile() {
          return props.openLocalFile
        },
        get localFileExists() {
          return props.localFileExists ?? parent?.localFileExists
        },
        get failed() {
          return props.failed
        },
        get codeBlocks() {
          if (props.codeBlocks === false) return undefined
          return props.codeBlocks ?? parent?.codeBlocks
        },
      }}
    >
      {props.children}
    </MarkdownContext.Provider>
  )
}

export const useMarkdown = () => useContext(MarkdownContext)

export function useMarkdownFailed(): MarkdownFailed {
  const markdown = useMarkdown()
  return (failure) => {
    if (markdown === undefined) reportError(failure.cause)
    else markdown.failed(failure)
  }
}
