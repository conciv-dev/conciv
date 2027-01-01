import {Swap} from './swap.js'
import {Tooltip} from './tooltip.js'
import Copy from 'lucide-solid/icons/copy'
import Check from 'lucide-solid/icons/check'
import type {PlacementSide} from './motion.js'
import {type JSX, Show, splitProps, untrack} from 'solid-js'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {createEventSignal} from '@solid-primitives/event-listener'
import {Button, type ButtonSize, type ButtonVariant} from './button.js'
import {type ClipboardCopy, type ClipboardCopyLabels, createClipboardCopy, writeClipboardText} from './clipboard.js'

export type ClipboardCopyTooltips = {idle: string; copied: string; failed: string}

const DEFAULT_TOOLTIPS: ClipboardCopyTooltips = {idle: 'Copy', copied: 'Copied', failed: 'Copy failed'}

const ICON = 'block'

export type ClipboardCopyButtonProps = {
  tooltips?: Partial<ClipboardCopyTooltips>
  labels?: Partial<ClipboardCopyLabels>
  resetMs?: number
  side?: PlacementSide
  variant?: Extract<ButtonVariant, 'ghost' | 'solid'>
  size?: Extract<ButtonSize, 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg'>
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
      <Tooltip.Root
        positioning={{placement: local.side ?? 'top'}}
        closeOnClick={false}
        closeOnPointerDown={false}
        feedback={clipboard.status() !== 'idle'}
      >
        <Tooltip.Trigger
          asChild={(triggerProps) => (
            <Button
              {...triggerProps({onClick: clipboard.copy})}
              variant={local.variant ?? 'ghost'}
              size={local.size ?? 'icon-sm'}
              class={local.class}
              aria-label={tooltip()}
              disabled={local.disabled}
              data-copied={clipboard.copied() ? '' : undefined}
              data-copy-failed={clipboard.failed() ? '' : undefined}
              ref={(element) => (button = element)}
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
                      fallback={<Check class={`${ICON} color-primary`} aria-hidden="true" />}
                    >
                      <TriangleAlert class={`${ICON} color-error`} aria-hidden="true" />
                    </Show>
                  </Swap.Indicator>
                  <Swap.Indicator type="off">
                    <Copy class={ICON} aria-hidden="true" />
                  </Swap.Indicator>
                </Swap.Root>
              </Show>
            </Button>
          )}
        />
        <Tooltip.Content>{tooltip()}</Tooltip.Content>
      </Tooltip.Root>
      <Show when={shared === undefined}>
        <span role="status" aria-live="polite" class="sr-only">
          {clipboard.announcement()}
        </span>
      </Show>
    </>
  )
}
