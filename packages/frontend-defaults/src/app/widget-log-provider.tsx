import {onCleanup, type JSX, type ParentProps} from 'solid-js'
import {startWidgetLog} from '@internal/log/client'
import {readLogRedact} from '@conciv/types/config-types'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {useSetupErrors} from './setup-errors.js'

export function WidgetLogProvider(props: ParentProps): JSX.Element {
  const platform = usePlatform()
  const {client} = useEngine().rpc
  const {tab} = useBrowserTab()
  const setupErrors = useSetupErrors()
  const logs = new AbortController()
  onCleanup(() => logs.abort())
  const widgetLog = startWidgetLog(client, logs.signal, {
    batchIntervalMs: platform.timings?.logBatchMs,
    redact: readLogRedact({config: platform.logRedact}),
    stamp: {browserTab: tab, widget: platform.id},
  })
  for (const error of setupErrors.collect())
    widgetLog.log.warn({message: 'the widget met an error while it was set up', action: 'setup', cause: error})
  return <WidgetLogContext.Provider value={widgetLog}>{props.children}</WidgetLogContext.Provider>
}
