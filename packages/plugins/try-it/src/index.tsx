import {z} from 'zod'
import {Plugin, Server, Style, type ServerEntry} from '@conciv/frontend-plugin-api'
import {connectPorts} from '@conciv/types/connect-ports'
import {ConnectProvider, createConnect} from './connect.js'
import {TryItConnectMachine} from './connect-machine.js'
import {ConnectPane} from './connect-pane.js'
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
    const connect = createConnect({
      timings: options,
      probe: probeCore({token: options.token, ports: connectPorts(), probeMs: options.probeMs}),
      log: ctx.log,
    })
    const cover = () => (
      <ConnectProvider connect={connect}>
        <ConnectPane ui={ctx.ui} token={options.token} />
      </ConnectProvider>
    )

    ctx.add(Server, () => ({
      ready: !TryItConnectMachine.awaitingFirstSweep(connect.state()),
      order: 0,
      entries: [entry(connect.state(), options.token, cover)],
    }))
  },
})

export default tryIt
