import {onCleanup, untrack, type JSX, type ParentProps} from 'solid-js'
import {startWidgetLog, type WidgetLogTarget} from '@internal/log/client'
import {readLogRedact} from '@conciv/types/config-types'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {createSimpleContext} from './simple-context.js'
import {usePlatform} from './platform.js'

const {use: useSendWidgetLogTo, provider: SendWidgetLogToProvider} = createSimpleContext({
  name: 'SendWidgetLogTo',
  init: (props: {value: (target: WidgetLogTarget) => void}) => untrack(() => props.value),
})

export {useSendWidgetLogTo}

export function WidgetLogProvider(props: ParentProps): JSX.Element {
  const platform = usePlatform()
  const logs = new AbortController()
  onCleanup(() => logs.abort())
  const started = startWidgetLog(logs.signal, {
    batchIntervalMs: platform.timings?.logBatchMs,
    redact: readLogRedact({config: platform.logRedact}),
  })
  return (
    <SendWidgetLogToProvider value={started.sendTo}>
      <WidgetLogContext.Provider value={started}>{props.children}</WidgetLogContext.Provider>
    </SendWidgetLogToProvider>
  )
}
