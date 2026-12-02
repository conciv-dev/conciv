import {createMemo, Show, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {TerminalPrimitive} from '../primitives/terminal.js'
import type {TerminalModel} from '../model.js'

const ROOT = 'relative flex flex-col flex-1 min-h-0'
const SCREEN_WRAP = 'flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden [transition:opacity_200ms_var(--chat-ease)]'
const SCREEN = 'flex-1 min-h-0 ps-3.5 py-3'
const CONNECTING = 'absolute inset-0 flex items-center justify-center text-[0.75rem] [color:var(--chat-text-3)]'
const BANNER =
  'flex items-center justify-between gap-2 m-2.5 py-2.5 px-3 rounded-[var(--chat-radius-lg)] text-[0.75rem] [background:var(--chat-frame-bg)] [border:1px_solid_var(--chat-line)] [color:var(--chat-frame-text)]'
const BANNER_BUTTON =
  'py-1.5 px-2.5 rounded-chat-sm border-0 text-[0.6875rem] font-semibold cursor-pointer [background:var(--chat-accent)] [color:var(--chat-on-accent)]'

function BackToChatButton(props: {onBackToChat: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onBackToChat()}})
  const api = createMemo(() => button.connect(service, normalizeProps))
  return (
    <button {...api().getRootProps()} class={BANNER_BUTTON}>
      Back to chat
    </button>
  )
}

export function Terminal(props: {model: TerminalModel; onBackToChat?: () => void; class?: string}): JSX.Element {
  const settled = () => props.model.status() === 'exited' || props.model.status() === 'error'
  return (
    <TerminalPrimitive.Root model={props.model} class={`${ROOT}  ${props.class ?? ''}`}>
      <div class="flex flex-1 flex-row min-h-0">
        <div class={SCREEN_WRAP} style={{opacity: settled() ? '0.45' : '1'}}>
          <TerminalPrimitive.Screen class={SCREEN} />
        </div>
      </div>
      <Show when={props.model.status() === 'connecting'}>
        <div class={CONNECTING} role="status">
          connecting…
        </div>
      </Show>
      <TerminalPrimitive.Banner>
        {(state) => (
          <div class={BANNER} role="alert">
            <span>{state.message ?? 'Terminal session ended'}</span>
            <Show when={props.onBackToChat}>
              <BackToChatButton onBackToChat={() => props.onBackToChat?.()} />
            </Show>
          </div>
        )}
      </TerminalPrimitive.Banner>
    </TerminalPrimitive.Root>
  )
}
