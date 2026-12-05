import {createMemo, Show, type JSX} from 'solid-js'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {TerminalPrimitive} from '../primitives/terminal.js'
import type {TerminalModel} from '../model.js'

const ROOT = 'relative flex flex-col flex-1 min-h-0'
const SCREEN_WRAP = 'flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden transition-opacity duration-200 ease-chat'
const SCREEN = 'flex-1 min-h-0 ps-3.5 py-3'
const CONNECTING = 'absolute inset-0 flex items-center justify-center text-chat-sm leading-inherit text-chat-text-3'
const BANNER =
  'pad-optical-3.5 flex items-center justify-between rounded-chat-lg text-chat-sm leading-inherit bg-chat-frame-bg border border-chat-line text-chat-frame-text'
const BANNER_BUTTON =
  'pad-optical-2 rounded-chat-sm border-0 text-chat-xs leading-inherit font-semibold cursor-pointer bg-chat-accent text-chat-on-accent'
const CAP = 'text-cap-box'

function BackToChatButton(props: {onBackToChat: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onBackToChat()}})
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={BANNER_BUTTON}>
      <span class={CAP}>Back to chat</span>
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
          <div class="p-2.5">
            <div class={BANNER} role="alert">
              <span class={CAP}>{state.message ?? 'Terminal session ended'}</span>
              <Show when={props.onBackToChat}>
                <BackToChatButton onBackToChat={() => props.onBackToChat?.()} />
              </Show>
            </div>
          </div>
        )}
      </TerminalPrimitive.Banner>
    </TerminalPrimitive.Root>
  )
}
