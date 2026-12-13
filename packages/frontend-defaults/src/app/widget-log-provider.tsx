import {onCleanup, type JSX, type ParentProps} from 'solid-js'
import {startWidgetLog} from '@internal/log/client'
import {readLogRedact} from '@conciv/types/config-types'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'

export function WidgetLogProvider(props: ParentProps): JSX.Element {
  const platform = usePlatform()
  const {client} = useEngine()
  const {tab, problems} = useBrowserTab()
  const logs = new AbortController()
  onCleanup(() => logs.abort())
  const widgetLog = startWidgetLog(client, logs.signal, {
    batchIntervalMs: platform.timings?.logBatchMs,
    redact: readLogRedact({config: platform.logRedact}),
    stamp: {browserTab: tab, widget: platform.id},
  })
  for (const problem of problems)
    widgetLog.log.warn({message: 'the browser tab claim met a problem', action: 'browser tab', cause: problem})
  return <WidgetLogContext.Provider value={widgetLog}>{props.children}</WidgetLogContext.Provider>
}
