import {createUniqueId, Show, type JSX} from 'solid-js'
import Check from 'lucide-solid/icons/check'
import Copy from 'lucide-solid/icons/copy'
import Download from 'lucide-solid/icons/download'
import MoreHorizontal from 'lucide-solid/icons/ellipsis'
import Pencil from 'lucide-solid/icons/pencil'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {Swap, Tooltip, TooltipIconButton, TooltipIconButtonSlot, type ClipboardCopyStatus} from '@conciv/ui-kit-system'
import {ActionBar, useCopyStatus, useExportMarkdown} from '../primitives/action-bar/action-bar.js'
import {ActionBarMore} from '../primitives/action-bar-more/action-bar-more.js'
import {FOCUS, HIGHLIGHT} from './classes.js'

const ICON = 14
const MORE_LABEL = 'More message actions'

const TRIGGER = `inline-flex items-center justify-center pad-optical-1.5 text-chat-xs leading-4 svg:icon-line rounded-chat-sm text-chat-text-2 cursor-pointer transition-colors duration-140 ease-chat hover:text-chat-text-hi hover:bg-chat-fill-strong data-open:bg-chat-fill-strong ${FOCUS}`
const MENU = 'min-w-32 p-1.5 rounded-chat-md border border-chat-line bg-chat-panel shadow-chat-lg anim-presence-in'
const ITEM = `flex items-center pad-optical-2 text-chat-sm rounded-chat-sm cursor-pointer select-none text-chat-text-2 hover:bg-chat-fill-strong hover:text-chat-text-hi outline-none ${HIGHLIGHT}`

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
          <TriangleAlert size={ICON} class="text-chat-danger" />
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
      <TooltipIconButton {...props.buttonProps} tooltip={COPY_TOOLTIP[status()]} size="icon-xs">
        <CopySwap />
      </TooltipIconButton>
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
      <Tooltip.Group>
        <ActionBar.Copy render={(buttonProps) => <CopyButton buttonProps={buttonProps} />} />
        <Show when={!props.readOnly}>
          <TooltipIconButtonSlot id={refreshId} tooltip="Refresh" size="icon-xs" disabled={props.refreshDisabled}>
            {(triggerProps) => (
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
          </TooltipIconButtonSlot>
          <ActionBarMore.Root ids={{trigger: moreId}}>
            <TooltipIconButtonSlot id={moreId} tooltip={MORE_LABEL}>
              {(triggerProps) => (
                <ActionBarMore.Trigger
                  asChild={(menuProps) => (
                    <button {...triggerProps(menuProps())} class={TRIGGER}>
                      <MoreHorizontal size={ICON} />
                    </button>
                  )}
                />
              )}
            </TooltipIconButtonSlot>
            <ActionBarMore.Content class={MENU}>
              <ExportMarkdownItem />
            </ActionBarMore.Content>
          </ActionBarMore.Root>
        </Show>
      </Tooltip.Group>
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
      <TooltipIconButtonSlot id={editId} tooltip="Edit" size="icon-xs">
        {(triggerProps) => (
          <ActionBar.Edit
            id={editId}
            render={(actionProps) => (
              <button {...triggerProps(actionProps)}>
                <Pencil size={ICON} />
              </button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
    </ActionBar.Root>
  )
}
