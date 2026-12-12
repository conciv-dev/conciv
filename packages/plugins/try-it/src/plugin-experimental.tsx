import {createSignal, type Accessor} from 'solid-js'
import {Plugin, Server, Style, type ServerEntry} from '@conciv/frontend-plugin-api'
import {connectPorts} from '@conciv/types/connect-ports'
import {connect, probeCore} from './connect.js'
import {TryItConnectMachine} from './connect-machine.js'
import {ConnectPane, type LocalNetworkAccessState} from './connect-pane.js'
import {z} from 'zod'
import pluginCss from './.generated/css.js'

const Milliseconds = z.number().int().positive()

const TryItOptions = z.object({
  token: z.uuid(),
  probeMs: Milliseconds.default(2_000),
  holdMs: Milliseconds.default(600),
  slowMs: Milliseconds.default(60_000),
})

declare global {
  interface Permissions {
    query(descriptor: {name: 'local-network-access'}): Promise<PermissionStatus>
  }
}

function localNetworkAccess(signal: AbortSignal): Accessor<LocalNetworkAccessState> {
  const [state, setState] = createSignal<LocalNetworkAccessState>('unknown')
  const follow = async () => {
    const status = await navigator.permissions.query({name: 'local-network-access'})
    if (signal.aborted) return
    setState(status.state)
    status.addEventListener('change', () => setState(status.state), {signal})
  }
  follow().catch(() => {
    if (!signal.aborted) setState('unsupported')
  })
  return state
}

function entry(state: TryItConnectMachine.ConnectState, token: string, cover: ServerEntry['cover']): ServerEntry {
  if (state.status === 'connected') {
    return {id: 'core', name: 'conciv', state: 'ready', http: {url: state.base, password: token}, cover}
  }
  return {id: 'core', name: 'conciv', state: 'starting', cover}
}

const tryIt: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const options = TryItOptions.parse(ctx.options)
    const connection = connect({
      timings: options,
      probe: probeCore(options.token, connectPorts(), options.probeMs),
      signal: ctx.signal,
    })
    const state = connection.state
    const access = localNetworkAccess(ctx.signal)
    const copied = () => connection.dispatch({type: 'copied'})
    const cover = () => (
      <ConnectPane ui={ctx.ui} token={options.token} state={state} localNetworkAccess={access} onCopied={copied} />
    )

    ctx.add(Server, () => ({
      ready: !TryItConnectMachine.awaitingFirstSweep(state()),
      order: 0,
      entries: [entry(state(), options.token, cover)],
    }))
  },
})

export default tryIt
