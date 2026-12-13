import {For, Show, type JSX} from 'solid-js'
import {groupBy} from 'es-toolkit'
import {TruncatedText} from '@conciv/ui-kit-system'
import {CodeBlockContent} from '@conciv/ui-kit-chat/tools'

export type SearchMatch = {file: string; line: number; snippet: string}

export type SearchFileGroup = {file: string; matches: SearchMatch[]}

const RECORD = /^(.+?):(\d+):(.*)$/

const MATCH_LINE = 'leading-chat-gutter'
const FILE_ROW = 'flex items-baseline gap-2 min-w-0'
const FILE_PATH = `min-w-0 truncate text-xs ${MATCH_LINE} font-mono color-base`
const FILE_COUNT = `flex-none text-xs leading-none font-mono color-faint`
const MATCH_ROW = 'flex items-start gap-2 min-w-0'
const LINE_NUMBER = `flex-none w-8 text-end tabular-nums text-xs ${MATCH_LINE} font-mono color-faint`
const SNIPPET = `min-w-0 flex-1 overflow-hidden ${MATCH_LINE} [--diffs-line-height:1.125rem] [mask-image:linear-gradient(to_right,#000_calc(100%_-_1.25rem),transparent)] [--diffs-overflow-override:clip]`
const GROUPS = 'flex flex-col min-w-0'

export function parseSearchMatches(text: string): SearchMatch[] {
  return text
    .split('\n')
    .map((line) => RECORD.exec(line.trimEnd()))
    .flatMap((match) => {
      const file = match?.[1]
      const line = match?.[2]
      const snippet = match?.[3]
      if (file === undefined || line === undefined || snippet === undefined) return []
      return [{file, line: Number(line), snippet}]
    })
}

export function groupSearchMatches(matches: readonly SearchMatch[]): SearchFileGroup[] {
  const byFile = groupBy(matches, (match) => match.file)
  return Object.entries(byFile).map(([file, entries]) => ({file, matches: entries}))
}

export function shortenPath(path: string): string {
  const segments = path.split('/').filter(Boolean)
  if (segments.length <= 3) return path
  return `…/${segments.slice(-3).join('/')}`
}

function detectLanguage(file: string): string | undefined {
  const extension = file.split('.').pop()
  return extension && extension !== file ? extension : undefined
}

function Snippet(props: {file: string; snippet: string}): JSX.Element {
  return (
    <div class={SNIPPET}>
      <CodeBlockContent
        wrap={false}
        file={{name: props.file, lang: detectLanguage(props.file), contents: props.snippet.trim()}}
      />
    </div>
  )
}

export function SearchMatches(props: {groups: SearchFileGroup[]}): JSX.Element {
  return (
    <div class={GROUPS}>
      <For each={props.groups}>
        {(group) => (
          <div class="min-w-0">
            <div class={FILE_ROW}>
              <TruncatedText class={FILE_PATH} text={group.file}>
                {shortenPath(group.file)}
              </TruncatedText>
              <Show when={group.matches.length > 1}>
                <span class={FILE_COUNT}>{group.matches.length}</span>
              </Show>
            </div>
            <For each={group.matches}>
              {(match) => (
                <div class={MATCH_ROW}>
                  <span class={LINE_NUMBER}>{match.line}</span>
                  <Snippet file={group.file} snippet={match.snippet} />
                </div>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  )
}
