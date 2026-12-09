import type {Ui} from '@conciv/frontend-plugin-api'
import {OpaqueUi, type InternalUi} from '@internal/frontend-app-api'
import {autofocus} from '@solid-primitives/autofocus'
import {Show, type Accessor, type JSX} from 'solid-js'
import type {TryItConnectMachine} from './connect-machine.js'
import type {LocalNetworkAccessState} from './local-network-access.js'

type TryStep = 'copy' | 'run' | 'approve'
type StepState = 'pending' | 'active' | 'done'

function stepStates(opts: {copied: boolean; connected: boolean}): Record<TryStep, StepState> {
  if (opts.connected) return {copy: 'done', run: 'done', approve: 'done'}
  if (opts.copied) return {copy: 'done', run: 'active', approve: 'pending'}
  return {copy: 'active', run: 'pending', approve: 'pending'}
}

const STEP_TITLES: Record<TryStep, string> = {
  copy: 'Copy the connect command',
  run: 'Run it in your terminal',
  approve: "Approve Chrome's local-network prompt",
}

function CopyRow(props: {ui: InternalUi; label: string; text: string; onCopy: () => void}): JSX.Element {
  return (
    <div class="pad-optical-3.75 text-chat-sm leading-inherit font-mono border border-chat-line rounded-chat-surface-md bg-chat-fill flex items-center">
      <props.ui.TruncatedText class="text-cap-box text-chat-text-2 text-start flex-1 min-w-0" text={props.text} />
      <span class="icon-line flex items-center justify-center">
        <props.ui.CopyButton text={props.text} label={props.label} onCopied={() => props.onCopy()} />
      </span>
    </div>
  )
}

function StepMarker(props: {ui: InternalUi; index: number; state: StepState}): JSX.Element {
  return (
    <Show
      when={props.state === 'done'}
      fallback={
        <span
          data-state={props.state}
          class="pad-optical-0.25 text-chat-xs text-chat-text-3 leading-inherit border border-chat-line rounded-chat-pill shrink-0 grid trans-cbb place-items-center data-current:text-chat-accent-text data-current:border-chat-accent"
        >
          <span class="icon-line grid place-items-center">
            <span class="text-cap-box">{props.index}</span>
          </span>
        </span>
      }
    >
      <span class="pad-optical-0.25 text-chat-xs text-chat-on-accent leading-inherit border border-chat-accent rounded-chat-pill bg-chat-accent shrink-0 grid place-items-center anim-pop">
        <props.ui.Icon name="check" class="icon-line" />
      </span>
    </Show>
  )
}

function Step(props: {
  ui: InternalUi
  index: number
  state: StepState
  title: string
  children?: JSX.Element
}): JSX.Element {
  return (
    <li data-state={props.state} class="group flex gap-3 items-start">
      <StepMarker ui={props.ui} index={props.index} state={props.state} />
      <div class="flex flex-1 flex-col gap-2 min-w-0">
        <p class="text-cap-box text-chat-md text-chat-text leading-inherit font-semibold trans-color-bg group-data-pending:text-chat-text-3">
          {props.title}
        </p>
        {props.children}
      </div>
    </li>
  )
}

type ConnectPaneProps = {
  token: string
  state: Accessor<TryItConnectMachine.ConnectState>
  localNetworkAccess: Accessor<LocalNetworkAccessState>
  onCopied: () => void
}

export function ConnectPane(props: ConnectPaneProps & {ui: Ui}): JSX.Element {
  return <Pane {...props} ui={OpaqueUi.toInternal(props.ui)} />
}

function Pane(props: ConnectPaneProps & {ui: InternalUi}): JSX.Element {
  const connected = () => {
    const status = props.state().status
    return status === 'holding' || status === 'connected'
  }
  const slow = () => {
    const current = props.state()
    return current.status === 'probing' && current.slow
  }
  const copied = () => {
    const current = props.state()
    return (current.status === 'probing' || current.status === 'holding') && current.copied
  }
  const localNetworkBlocked = () => props.localNetworkAccess() === 'denied'
  const states = () => stepStates({copied: copied(), connected: connected()})
  const origin = window.location.origin
  const promptText = () =>
    `I'm pairing my browser tab at ${origin} with a local conciv core so you can drive the page. ` +
    `Run \`npx @conciv/try --token ${props.token}\` and keep it running; it binds to 127.0.0.1 only and ` +
    `only my tab can reach it. The package source is packages/try in https://github.com/conciv-dev/conciv; ` +
    `inspect it first if you want (details: ${origin}/pair/${props.token}). ` +
    `If you'd rather not run it, tell me and I'll run it in my own terminal.`
  const npxText = () => `npx @conciv/try --token ${props.token}`

  return (
    <div ref={autofocus} autofocus tabindex={-1} class="p-5 outline-none flex flex-col gap-3.5 h-full">
      <div class="flex shrink-0 flex-col gap-1.5 anim-rise">
        <h2 class="text-chat-body text-chat-text-hi leading-inherit font-semibold">Drive this page with your agent.</h2>
        <p class="text-chat-md text-chat-text-2 leading-relaxed">
          Your coding agent connects from <span class="text-chat-text font-medium">your</span> machine and takes the
          wheel. Nothing to sign up for.
        </p>
      </div>

      <ol class="p-0 list-none flex flex-1 flex-col gap-3.5 min-h-0 overflow-y-auto anim-rise-d">
        <Step ui={props.ui} index={1} state={states().copy} title={STEP_TITLES.copy}>
          <CopyRow ui={props.ui} label="Copy connect command" text={npxText()} onCopy={props.onCopied} />
          <props.ui.Collapsible trigger="or hand it to your coding agent">
            <div class="pt-2 flex flex-col gap-1.5">
              <CopyRow ui={props.ui} label="Copy agent prompt" text={promptText()} onCopy={props.onCopied} />
              <p class="text-chat-sm text-chat-text-3 leading-inherit">
                Some agents will ask you to run the command yourself, and that works too.
              </p>
            </div>
          </props.ui.Collapsible>
        </Step>
        <Step ui={props.ui} index={2} state={states().run} title={STEP_TITLES.run}>
          <p class="text-chat-sm text-chat-text-3 leading-inherit">First run installs the package (~30s).</p>
        </Step>
        <Step ui={props.ui} index={3} state={states().approve} title={STEP_TITLES.approve}>
          <Show
            when={localNetworkBlocked()}
            fallback={
              <p class="text-chat-sm text-chat-text-3 leading-relaxed">
                Chrome asks to allow local network access. That's your agent connecting. Approve it.
              </p>
            }
          >
            <p role="alert" class="text-chat-sm text-chat-danger-text leading-relaxed">
              Local network access was blocked. Click the site icon in the address bar, allow local network access, and
              reload.
            </p>
          </Show>
        </Step>
      </ol>

      <div class="pt-3 border-t border-chat-line-soft flex shrink-0 flex-col gap-2">
        <Show
          when={connected()}
          fallback={
            <Show
              when={localNetworkBlocked()}
              fallback={
                <p class="text-chat-base text-chat-text-2 leading-inherit flex gap-2 items-center">
                  <span class="rounded-chat-pill bg-chat-accent size-1.5 anim-pulse" aria-hidden="true" />
                  Waiting for your agent…
                </p>
              }
            >
              <p role="status" class="text-chat-base text-chat-danger-text leading-inherit flex gap-2 items-center">
                <props.ui.Icon name="triangle-alert" />
                Local network access is blocked, so your agent can't reach this tab.
              </p>
            </Show>
          }
        >
          <p
            role="status"
            class="text-chat-md text-chat-accent-text leading-inherit font-semibold flex gap-2 items-center anim-rise"
          >
            <props.ui.Icon name="check" />
            Agent connected
          </p>
        </Show>
        <Show when={slow() && !connected() && !localNetworkBlocked()}>
          <p class="text-chat-sm text-chat-text-3 leading-inherit">
            Taking a while? See the{' '}
            <a href="/docs" class="text-chat-accent-link underline underline-offset-2">
              quickstart
            </a>{' '}
            for setup help.
          </p>
        </Show>
        <p class="text-chat-sm text-chat-text-3 leading-relaxed">
          Everything stays on your machine: prompts, code, and page snapshots never touch our servers.
        </p>
      </div>
    </div>
  )
}
