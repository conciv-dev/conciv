import {Show, splitProps, untrack, type JSX} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import Check from 'lucide-solid/icons/check'
import Copy from 'lucide-solid/icons/copy'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {createClipboardCopy, writeClipboardText, type ClipboardCopy, type ClipboardCopyLabels} from './clipboard.js'
import {Swap} from './swap.js'
import {
  TooltipIconButton,
  type TooltipIconButtonSide,
  type TooltipIconButtonSize,
  type TooltipIconButtonVariant,
} from './tooltip-icon-button.js'

export type ClipboardCopyTooltips = {idle: string; copied: string; failed: string}

const DEFAULT_TOOLTIPS: ClipboardCopyTooltips = {idle: 'Copy', copied: 'Copied', failed: 'Copy failed'}

const ICON = 'size-3.5 block'

export type ClipboardCopyButtonProps = {
  tooltips?: Partial<ClipboardCopyTooltips>
  labels?: Partial<ClipboardCopyLabels>
  resetMs?: number
  side?: TooltipIconButtonSide
  variant?: TooltipIconButtonVariant
  size?: TooltipIconButtonSize
  class?: string
  disabled?: boolean
  writeText?: (text: string) => Promise<void>
  onCopied?: () => void
  onFailed?: () => void
} & ({text: string; clipboard?: undefined} | {clipboard: ClipboardCopy; text?: undefined})

export function ClipboardCopyButton(props: ClipboardCopyButtonProps): JSX.Element {
  const [local] = splitProps(props, [
    'text',
    'clipboard',
    'tooltips',
    'labels',
    'resetMs',
    'side',
    'variant',
    'size',
    'class',
    'disabled',
    'writeText',
    'onCopied',
    'onFailed',
  ])
  const shared = untrack(() => local.clipboard)
  const clipboard =
    shared ??
    createClipboardCopy({
      text: () => local.text ?? '',
      resetMs: () => local.resetMs,
      labels: () => local.labels,
      writeText: (text) => (local.writeText ?? writeClipboardText)(text),
      onCopied: () => local.onCopied?.(),
      onFailed: () => local.onFailed?.(),
    })
  let button: HTMLButtonElement | undefined
  const engagedBy = createEventSignal(() => button ?? [], ['pointerenter', 'focus', 'pointerdown'])
  const engaged = () => engagedBy() !== undefined || clipboard.status() !== 'idle'
  const tooltip = () => {
    const tooltips = {...DEFAULT_TOOLTIPS, ...local.tooltips}
    if (clipboard.copied()) return tooltips.copied
    return clipboard.failed() ? tooltips.failed : tooltips.idle
  }
  return (
    <>
      <TooltipIconButton
        tooltip={tooltip()}
        side={local.side}
        variant={local.variant}
        size={local.size ?? (local.class === undefined ? 'icon-sm' : undefined)}
        class={local.class}
        disabled={local.disabled}
        keepOpenOnClick
        data-copied={clipboard.copied() ? '' : undefined}
        data-copy-failed={clipboard.failed() ? '' : undefined}
        ref={(element) => (button = element)}
        onClick={clipboard.copy}
      >
        <Show
          when={engaged()}
          fallback={
            <Swap.Resting>
              <Copy class={ICON} aria-hidden="true" />
            </Swap.Resting>
          }
        >
          <Swap.Root swap={clipboard.status() !== 'idle'}>
            <Swap.Indicator type="on">
              <Show
                when={clipboard.failed()}
                fallback={<Check class={`${ICON} text-chat-accent`} aria-hidden="true" />}
              >
                <TriangleAlert class={`${ICON} text-chat-danger`} aria-hidden="true" />
              </Show>
            </Swap.Indicator>
            <Swap.Indicator type="off">
              <Copy class={ICON} aria-hidden="true" />
            </Swap.Indicator>
          </Swap.Root>
        </Show>
      </TooltipIconButton>
      <Show when={shared === undefined}>
        <span role="status" aria-live="polite" class="sr-only">
          {clipboard.announcement()}
        </span>
      </Show>
    </>
  )
}
