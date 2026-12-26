import {onCleanup} from 'solid-js'
import {z} from 'zod'

import {Plugin, Server, Style, type ServerEntry} from '@conciv/frontend-plugin-api'
import {connectPorts} from '@conciv/types/connect-ports'
import {connect} from './connect.js'
import {TryItConnectMachine} from './connect-machine.js'
import {ConnectPane} from './connect-pane.js'
import {localNetworkAccess} from './local-network-access.js'
import {probeCore} from './probe.js'
import pluginCss from './.generated/css.js'

const Milliseconds = z.number().int().positive()

const TryItOptions = z.object({
  token: z.uuid(),
  probeMs: Milliseconds.default(2_000),
  holdMs: Milliseconds.default(600),
  slowMs: Milliseconds.default(60_000),
})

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
    const ports = connectPorts()
    const probe = (signal: AbortSignal) => probeCore(options.token, ports, options.probeMs, signal)
    const {state, dispatch, dispose} = connect({timings: options, probe})
    onCleanup(dispose)
    const access = localNetworkAccess(ctx.log)
    const copied = () => dispatch({type: 'copied'})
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
