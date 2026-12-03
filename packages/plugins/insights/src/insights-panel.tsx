import type {JSX} from 'solid-js'
import {JobsSection} from './jobs-section.js'
import {LogsSection} from './logs-section.js'
import type {SectionProps} from './loaded.js'
import {OverviewSection} from './overview-section.js'
import {RunsSection} from './runs-section.js'
import {SessionsSection} from './sessions-section.js'
import type {View} from './view-state.js'

export function InsightsPanel(props: SectionProps & {view: View; sessionId: string}): JSX.Element {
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
            content: () => <OverviewSection ui={props.ui} utils={props.utils} view={props.view} />,
          },
          {
            value: 'Logs',
            label: 'Logs',
            content: () => <LogsSection ui={props.ui} utils={props.utils} view={props.view} />,
          },
          {
            value: 'Runs',
            label: 'Runs',
            content: () => <RunsSection ui={props.ui} utils={props.utils} view={props.view} />,
          },
          {value: 'Sessions', label: 'Sessions', content: () => <SessionsSection ui={props.ui} utils={props.utils} />},
          {
            value: 'Jobs',
            label: 'Jobs',
            content: () => <JobsSection ui={props.ui} utils={props.utils} sessionId={props.sessionId} />,
          },
        ]}
      />
    </div>
  )
}
