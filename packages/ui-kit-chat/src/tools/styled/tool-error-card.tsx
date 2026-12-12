import {createMemo, Show, type JSX} from 'solid-js'
import OctagonAlert from 'lucide-solid/icons/octagon-alert'
import {ClipboardCopyButton, Collapsible, TruncatedText} from '@conciv/ui-kit-system'
import {BLOCK, FOLD_LINE, FOLD_STACK, FoldIndicator, TRACE_TEXT} from '../../styled/trace/trace-row.js'
import {useRowHover} from '../../styled/row-glide.js'
import {TraceBodyFrame} from '../../styled/trace/output-block.js'
import {OUTCOME_TONE} from '../primitives/tool-presentation.js'
import {toolErrorTitle} from '../primitives/tool-error-subtitle.js'

export interface ToolErrorCardProps {
  tool: string
  error: string
  title?: string
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  subtitle?: string
}

const ICON = `flex-none inline-flex w-[var(--chat-mark)] justify-center ${OUTCOME_TONE.error.text}`
const TITLE = `${TRACE_TEXT} flex-none color-base`
const SUBTITLE = `${TRACE_TEXT} flex-initial max-w-1/2 color-muted`
const SUMMARY = `${TRACE_TEXT} flex-1 ${OUTCOME_TONE.error.text}`
const CONTENT = 'relative pe-8'
const COPY =
  'absolute top-0 end-0 transition-opacity duration-150 ease-out motion-reduce:transition-none media-mouse:opacity-0 media-mouse:pointer-events-none media-mouse:group-hover/error:opacity-100 media-mouse:group-hover/error:pointer-events-auto media-mouse:group-focus-within/error:opacity-100 media-mouse:group-focus-within/error:pointer-events-auto'
const COPY_RESET_MS = 3000
const COPY_LABELS = {copied: 'Copied the error', failed: 'Could not copy the error'}
const COPY_TOOLTIPS = {idle: 'Copy error'}

export function ToolErrorCard(props: ToolErrorCardProps): JSX.Element {
  const name = () => props.title || toolErrorTitle(props.tool)
  const hover = useRowHover()
  const cleaned = createMemo(() => props.error.replace(/^Error:\s*/, '').trim())
  const tail = createMemo(() => {
    const prefix = `${props.tool} `
    return cleaned().startsWith(prefix) ? cleaned().slice(prefix.length) : cleaned()
  })
  const summary = createMemo(() => {
    const head = (tail().split(': ')[0] ?? '').trim()
    if (!head) return 'Failed'
    return `${head.charAt(0).toUpperCase()}${head.slice(1)}`
  })
  return (
    <Collapsible.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(details) => props.onOpenChange?.(details.open)}
      class={`group/error ${FOLD_STACK}`}
    >
      <Collapsible.Trigger class={`${FOLD_LINE}  ${hover}`} data-rail-line="">
        <span class={ICON} role="img" aria-label="error">
          <OctagonAlert class="size-3" aria-hidden="true" />
        </span>
        <span class={TITLE}>{name()}</span>
        <Show when={props.subtitle}>{(subtitle) => <TruncatedText class={SUBTITLE} text={subtitle()} />}</Show>
        <Collapsible.Context>
          {(collapsible) => (
            <Show when={!collapsible().open}>
              <span class={SUMMARY}>{summary()}</span>
            </Show>
          )}
        </Collapsible.Context>
        <FoldIndicator />
      </Collapsible.Trigger>
      <Collapsible.Content data-row-body="">
        <div class={BLOCK}>
          <TraceBodyFrame tone="error">
            <div class={CONTENT}>
              <Collapsible.Context>
                {(collapsible) => (
                  <Show when={collapsible().open}>
                    <div class={COPY}>
                      <ClipboardCopyButton
                        text={cleaned()}
                        resetMs={COPY_RESET_MS}
                        labels={COPY_LABELS}
                        tooltips={COPY_TOOLTIPS}
                        size="xs"
                      />
                    </div>
                  </Show>
                )}
              </Collapsible.Context>
              <p class="whitespace-pre-wrap wrap-anywhere">{cleaned()}</p>
            </div>
          </TraceBodyFrame>
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
