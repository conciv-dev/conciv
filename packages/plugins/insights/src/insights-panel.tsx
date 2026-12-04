import {untrack, type JSX} from 'solid-js'
import {useQueryClient, type QueryUtils} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {createInsightsData, type InsightsClient} from './insights-data.js'
import {LogsSection} from './logs-section.js'
import {OverviewSection} from './overview-section.js'
import {RunsSection} from './runs-section.js'
import {SessionsSection} from './sessions-section.js'
import type {View} from './view-state.js'

type PanelProps = {
  readonly ui: InternalUi
  readonly utils: () => QueryUtils
  readonly rpc: InsightsClient
  readonly view: View
}

export function InsightsPanel(props: PanelProps): JSX.Element {
  const data = createInsightsData(
    untrack(() => props.rpc),
    useQueryClient(),
    untrack(() => props.utils()),
  )
  return (
    <div class="px-3 pb-3 flex flex-1 flex-col min-h-0">
      <props.ui.Tabs
        label="Insights sections"
        value={props.view.state.section}
        onValueChange={(section) => props.view.set('section', section)}
        tabs={[
          {
            value: 'Overview',
            label: 'Overview',
            content: () => <OverviewSection ui={props.ui} utils={props.utils} data={data} view={props.view} />,
          },
          {
            value: 'Logs',
            label: 'Logs',
            content: () => <LogsSection ui={props.ui} utils={props.utils} data={data} view={props.view} />,
          },
          {
            value: 'Runs',
            label: 'Runs',
            content: () => <RunsSection ui={props.ui} utils={props.utils} data={data} view={props.view} />,
          },
          {
            value: 'Sessions',
            label: 'Sessions',
            content: () => <SessionsSection ui={props.ui} utils={props.utils} data={data} view={props.view} />,
          },
        ]}
      />
    </div>
  )
}
