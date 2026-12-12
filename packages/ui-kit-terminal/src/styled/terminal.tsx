import {createMemo, Show, type JSX} from 'solid-js'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {TerminalPrimitive} from '../primitives/terminal.js'
import type {TerminalModel} from '../model.js'

const ROOT = 'relative flex flex-col flex-1 min-h-0'
const SCREEN_WRAP = 'flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden transition-opacity duration-200 ease-out'
const SCREEN_WRAP_SETTLED = `${SCREEN_WRAP} opacity-45`
const SCREEN = 'flex-1 min-h-0 ps-3.5 py-3'
const CONNECTING = 'absolute inset-0 flex items-center justify-center text-xs leading-inherit color-faint'
const BANNER =
  'pad-optical-3.5 flex items-center justify-between rounded-xl text-xs leading-inherit bg-sunken border border-base color-muted'
const BANNER_BUTTON =
  'pad-optical-2 rounded-sm border-0 text-xs leading-inherit font-semibold cursor-pointer bg-primary color-inverted'

function BackToChatButton(props: {onBackToChat: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onBackToChat()}})
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={BANNER_BUTTON}>
      <span class="text-cap-box">Back to chat</span>
    </button>
  )
}

export function Terminal(props: {model: TerminalModel; onBackToChat?: () => void; class?: string}): JSX.Element {
  const settled = () => props.model.status() === 'exited' || props.model.status() === 'error'
  return (
    <TerminalPrimitive.Root model={props.model} class={`${ROOT}  ${props.class ?? ''}`}>
      <div class="flex flex-1 flex-row min-h-0">
        <div class={settled() ? SCREEN_WRAP_SETTLED : SCREEN_WRAP}>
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
              <span class="text-cap-box">{state.message ?? 'Terminal session ended'}</span>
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
