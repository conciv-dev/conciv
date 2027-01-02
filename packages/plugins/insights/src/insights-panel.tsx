import {type JSX, untrack} from 'solid-js'
import {LogsSection} from './logs-section.js'
import {RunsSection} from './runs-section.js'
import type {DetailsDeps} from './details-deps.js'
import {useQueryClient} from '@conciv/client/solid'
import {createInsightsData} from './insights-data.js'
import {OverviewSection} from './overview-section.js'
import {SessionsSection} from './sessions-section.js'
import {useQueryClient} from '@conciv/frontend-plugin-api'

export function InsightsPanel(props: DetailsDeps): JSX.Element {
  const data = createInsightsData(
    untrack(() => props.rpc),
    useQueryClient(),
    untrack(() => props.utils()),
  )
  return (
    <div class="pb-3 flex flex-1 flex-col min-h-0">
      <props.ui.Tabs
        label="Insights sections"
        value={props.view.state.section}
        onValueChange={(value) => props.view.set('section', value)}
        tabs={[
          {value: 'Overview', label: 'Overview', content: () => <OverviewSection {...props} data={data} />},
          {value: 'Logs', label: 'Logs', content: () => <LogsSection {...props} data={data} />},
          {value: 'Runs', label: 'Runs', content: () => <RunsSection {...props} data={data} />},
          {value: 'Sessions', label: 'Sessions', content: () => <SessionsSection {...props} data={data} />},
        ]}
      />
    </div>
  )
}
