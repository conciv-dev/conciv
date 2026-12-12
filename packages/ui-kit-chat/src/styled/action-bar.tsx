import {createUniqueId, Show, type JSX} from 'solid-js'
import Check from 'lucide-solid/icons/check'
import Copy from 'lucide-solid/icons/copy'
import Download from 'lucide-solid/icons/download'
import MoreHorizontal from 'lucide-solid/icons/ellipsis'
import Pencil from 'lucide-solid/icons/pencil'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {Button, buttonClass, Swap, Tooltip, type ClipboardCopyStatus} from '@conciv/ui-kit-system'
import {ActionBar, useCopyStatus, useExportMarkdown} from '../primitives/action-bar/action-bar.js'
import {ActionBarMore} from '../primitives/action-bar-more/action-bar-more.js'
import {FOCUS, HIGHLIGHT} from './classes.js'

const ICON = 14
const MORE_LABEL = 'More message actions'

const TRIGGER = `inline-flex items-center justify-center pad-optical-1.5 text-chat-xs leading-4 svg:icon-line rounded-chat-sm color-muted cursor-pointer transition-colors duration-140 ease-chat hover:color-base hover:bg-active data-open:bg-active ${FOCUS}`
const ICON_BUTTON = buttonClass({variant: 'ghost', size: 'icon-xs'})
const MENU = 'min-w-32 p-1.5 rounded-chat-md border border-base bg-base shadow-chat-lg anim-presence-in'
const ITEM = `flex items-center pad-optical-2 text-chat-sm rounded-chat-sm cursor-pointer select-none color-muted hover:bg-active hover:color-base outline-none ${HIGHLIGHT}`

function ExportMarkdownItem(): JSX.Element {
  const exportMarkdown = useExportMarkdown()
  return (
    <ActionBarMore.Item value="export-markdown" onSelect={exportMarkdown} class={ITEM}>
      <Download size={14} />
      Export as Markdown
    </ActionBarMore.Item>
  )
}

const COPY_TOOLTIP: Record<ClipboardCopyStatus, string> = {idle: 'Copy', copied: 'Copied', failed: 'Copy failed'}
const COPY_MESSAGE: Record<ClipboardCopyStatus, string> = {
  idle: '',
  copied: 'Copied the message',
  failed: 'Could not copy the message',
}

function CopySwap(): JSX.Element {
  const status = useCopyStatus()
  return (
    <Swap.Root swap={status() !== 'idle'}>
      <Swap.Indicator type="on">
        <Show when={status() === 'failed'} fallback={<Check size={ICON} />}>
          <TriangleAlert size={ICON} class="color-error" />
        </Show>
      </Swap.Indicator>
      <Swap.Indicator type="off">
        <Copy size={ICON} />
      </Swap.Indicator>
    </Swap.Root>
  )
}

function CopyButton(props: {buttonProps: JSX.ButtonHTMLAttributes<HTMLButtonElement>}): JSX.Element {
  const status = useCopyStatus()
  return (
    <>
      <Tooltip.Root>
        <Tooltip.Trigger
          {...props.buttonProps}
          asChild={(triggerProps) => (
            <Button {...triggerProps()} variant="ghost" size="icon-xs" aria-label={COPY_TOOLTIP[status()]}>
              <CopySwap />
            </Button>
          )}
        />
        <Tooltip.Content>{COPY_TOOLTIP[status()]}</Tooltip.Content>
      </Tooltip.Root>
      <span role="status" aria-live="polite" class="sr-only">
        {COPY_MESSAGE[status()]}
      </span>
    </>
  )
}

const AUTOHIDE_VISIBILITY =
  'transition-opacity duration-110 ease-chat motion-reduce:transition-none data-autohide:opacity-0 data-autohide:pointer-events-none data-autohide:data-active-true:opacity-100 data-autohide:data-active-true:pointer-events-auto data-autohide:focus-within:opacity-100 data-autohide:focus-within:pointer-events-auto'

const ASSISTANT_BAR_CLASS = `flex gap-0.5 pointer-events-auto ${AUTOHIDE_VISIBILITY}`

export function AssistantActionBar(props: {
  readOnly?: boolean
  refreshDisabled?: boolean
  keepVisible?: boolean
}): JSX.Element {
  const autohide = () => {
    if (props.keepVisible === undefined) return 'not-last'
    return props.keepVisible ? 'never' : 'always'
  }
  const refreshId = createUniqueId()
  const moreId = createUniqueId()
  return (
    <ActionBar.Root
      hideWhenRunning
      autohide={autohide()}
      autohideFloat="always"
      role="toolbar"
      aria-label="Message actions"
      class={ASSISTANT_BAR_CLASS}
    >
      <ActionBar.Copy render={(buttonProps) => <CopyButton buttonProps={buttonProps} />} />
      <Show when={!props.readOnly}>
        <Tooltip.Root ids={{trigger: refreshId}} disabled={props.refreshDisabled}>
          <Tooltip.Trigger
            class={ICON_BUTTON}
            aria-label="Refresh"
            asChild={(triggerProps) => (
              <ActionBar.Reload
                id={refreshId}
                aria-label="Refresh"
                disabled={props.refreshDisabled}
                render={(actionProps) => (
                  <button {...triggerProps(actionProps)}>
                    <RefreshCw size={ICON} />
                  </button>
                )}
              />
            )}
          />
          <Tooltip.Content>Refresh</Tooltip.Content>
        </Tooltip.Root>
        <ActionBarMore.Root ids={{trigger: moreId}}>
          <Tooltip.Root ids={{trigger: moreId}}>
            <Tooltip.Trigger
              aria-label={MORE_LABEL}
              asChild={(triggerProps) => (
                <ActionBarMore.Trigger
                  asChild={(menuProps) => (
                    <button {...triggerProps(menuProps())} class={TRIGGER}>
                      <MoreHorizontal size={ICON} />
                    </button>
                  )}
                />
              )}
            />
            <Tooltip.Content>{MORE_LABEL}</Tooltip.Content>
          </Tooltip.Root>
          <ActionBarMore.Content class={MENU}>
            <ExportMarkdownItem />
          </ActionBarMore.Content>
        </ActionBarMore.Root>
      </Show>
    </ActionBar.Root>
  )
}

export function UserActionBar(): JSX.Element {
  const editId = createUniqueId()
  return (
    <ActionBar.Root
      hideWhenRunning
      autohide="not-last"
      autohideFloat="always"
      role="toolbar"
      aria-label="Message actions"
      class={`flex flex-col pointer-events-auto items-end data-floating:bottom-0 data-floating:right-0 data-floating:absolute ${AUTOHIDE_VISIBILITY}`}
    >
      <Tooltip.Root ids={{trigger: editId}}>
        <Tooltip.Trigger
          class={ICON_BUTTON}
          aria-label="Edit"
          asChild={(triggerProps) => (
            <ActionBar.Edit
              id={editId}
              render={(actionProps) => (
                <button {...triggerProps(actionProps)}>
                  <Pencil size={ICON} />
                </button>
              )}
            />
          )}
        />
        <Tooltip.Content>Edit</Tooltip.Content>
      </Tooltip.Root>
    </ActionBar.Root>
  )
}
