import {Show, type JSX, type ParentProps} from 'solid-js'
import X from 'lucide-solid/icons/x'
import {TooltipIconButton} from '@conciv/ui-kit-system'
import {useSettings} from '../app/context.js'
import {usePanelChrome} from '../app/panel-chrome.js'

const RAIL =
  'flex h-15 shrink-0 box-border items-center gap-2.5 pe-3 ps-5 pt-[13px] pb-[13px] [border-block-end:1px_solid_var(--chat-line-soft)]'
export const RAIL_LEFT = 'flex flex-1 flex-col justify-center min-w-0 gap-[3px]'
export const RAIL_MICROLABEL =
  '[font-family:var(--chat-mono)] text-[length:var(--chat-text-micro)] leading-[1.2] uppercase tracking-[0.14em] [color:var(--chat-microlabel)] whitespace-nowrap'
export const RAIL_TITLE_ROW =
  'group flex items-center gap-1 min-w-0 min-h-7 [font-family:var(--chat-font-display)] text-[14.5px] leading-[1.25] font-semibold tracking-[-0.012em] [color:var(--chat-text-hi)]'
export const GHOST =
  'bg-transparent border border-transparent text-chat-text-2 cursor-pointer inline-flex items-center justify-center size-7 rounded-chat-sm [transition:background-color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease)] hover:[background:var(--chat-fill)] hover:[border-color:var(--chat-line-soft)] hover:text-chat-text'

function CloseChatButton(): JSX.Element {
  const panelChrome = usePanelChrome()
  const settings = useSettings()
  return (
    <Show when={settings.surface !== 'dock'}>
      <TooltipIconButton tooltip="Close chat" class={GHOST} onClick={() => panelChrome.close()}>
        <X class="size-3.5 block" strokeWidth={1.75} aria-hidden="true" />
      </TooltipIconButton>
    </Show>
  )
}

export function PanelRail(props: ParentProps): JSX.Element {
  return (
    <header class={RAIL}>
      {props.children}
      <CloseChatButton />
    </header>
  )
}
