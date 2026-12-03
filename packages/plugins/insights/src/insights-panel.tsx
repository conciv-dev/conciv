import {createUniqueId, For, Match, Switch, type JSX} from 'solid-js'
import {JobsSection} from './jobs-section.js'
import {LogsSection} from './logs-section.js'
import type {SectionProps} from './loaded.js'
import {RunsSection} from './runs-section.js'
import {SessionsSection} from './sessions-section.js'
import {SECTIONS, type View} from './view-state.js'

const SEGMENT =
  'flex-1 min-h-11 px-2 flex items-center justify-center text-chat-sm rounded-chat-pill cursor-pointer select-none transition-colors duration-chat-fast ease-chat motion-reduce:transition-none [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-solid [&:has(:focus-visible)]:outline-chat-accent'

function SectionSwitch(props: {view: View}): JSX.Element {
  const name = createUniqueId()
  return (
    <fieldset class="m-0 p-0.5 border-0 rounded-chat-pill bg-chat-sunken flex gap-0.5">
      <legend class="sr-only">Section</legend>
      <For each={SECTIONS}>
        {(section) => (
          <label
            class={SEGMENT}
            classList={{
              'bg-chat-panel text-chat-text font-medium': props.view.state.section === section,
              'text-chat-text-2 hover:text-chat-text': props.view.state.section !== section,
            }}
          >
            <input
              type="radio"
              name={name}
              class="sr-only"
              checked={props.view.state.section === section}
              onChange={() => props.view.set('section', section)}
            />
            {section}
          </label>
        )}
      </For>
    </fieldset>
  )
}

export function InsightsPanel(props: SectionProps & {view: View; sessionId: string}): JSX.Element {
  return (
    <div class="p-3 flex flex-col gap-3 min-w-0">
      <SectionSwitch view={props.view} />
      <Switch>
        <Match when={props.view.state.section === 'Logs'}>
          <LogsSection ui={props.ui} utils={props.utils} view={props.view} />
        </Match>
        <Match when={props.view.state.section === 'Runs'}>
          <RunsSection ui={props.ui} utils={props.utils} view={props.view} />
        </Match>
        <Match when={props.view.state.section === 'Sessions'}>
          <SessionsSection ui={props.ui} utils={props.utils} />
        </Match>
        <Match when={props.view.state.section === 'Jobs'}>
          <JobsSection ui={props.ui} utils={props.utils} sessionId={props.sessionId} />
        </Match>
      </Switch>
    </div>
  )
}
