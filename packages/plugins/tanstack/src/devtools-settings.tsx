import {For, Show, type Accessor, type JSX} from 'solid-js'
import DatabaseIcon from 'lucide-solid/icons/database'
import LayersIcon from 'lucide-solid/icons/layers'
import RouteIcon from 'lucide-solid/icons/route'
import {SettingsPage, type Context, type IconName, type Ui} from '@conciv/frontend-plugin-api'
import * as FlightMachine from './devtools-flight-machine.js'
import {TABS, type Tab} from './devtools-flight-animation.js'
import type {DevtoolsFlight} from './devtools-flight.js'
import {findWrapper, type Announced} from './devtools-wrappers.js'
import {follow} from './solid-runtime.js'

type Devtool = FlightMachine.Devtool

const PRODUCTS: Record<Devtool, {readonly name: string; readonly icon: typeof RouteIcon}> = {
  router: {name: 'TanStack Router', icon: RouteIcon},
  query: {name: 'TanStack Query', icon: DatabaseIcon},
  unified: {name: 'TanStack Devtools', icon: LayersIcon},
}

const SWITCH_LABELS: Record<Devtool, string> = {
  router: "Show TanStack Router's button",
  query: "Show TanStack Query's button",
  unified: "Show TanStack Devtools' button",
}

const SETTINGS_KEYWORDS = 'tanstack devtools button floating router query'

function readRows(
  announced: Announced,
  listed: Readonly<Record<Tab, Accessor<boolean>>>,
  state: FlightMachine.State,
): readonly Devtool[] {
  return FlightMachine.DEVTOOLS.filter(
    (id) =>
      (findWrapper(announced, id) !== undefined && TABS[id].some((tab) => listed[tab]())) ||
      state.buttons[id] !== 'untouched',
  )
}

function renderDevtoolTitle(id: Devtool): JSX.Element {
  const product = PRODUCTS[id]
  const Icon = product.icon
  return (
    <span class="inline-flex gap-2 items-center">
      <Icon aria-hidden="true" class="text-chat-text-3 shrink-0 size-4" />
      {product.name}
    </span>
  )
}

function DevtoolsSettings(props: {
  readonly ui: Ui
  readonly state: Accessor<FlightMachine.State>
  readonly rows: Accessor<readonly Devtool[]>
  readonly send: (event: FlightMachine.Event) => void
}): JSX.Element {
  return (
    <props.ui.SettingsLayout title="TanStack">
      <props.ui.SettingsSection title="Devtools buttons">
        <Show
          when={props.rows().length > 0}
          fallback={<props.ui.SettingsRow title="No TanStack devtools buttons on this page." />}
        >
          <For each={props.rows()}>
            {(id) => (
              <props.ui.SettingsRow
                id={`${id}-button`}
                title={renderDevtoolTitle(id)}
                description="Off: conciv's tab replaces it."
              >
                <props.ui.Switch
                  label={SWITCH_LABELS[id]}
                  hideLabel
                  checked={!FlightMachine.isHiding(props.state().buttons[id])}
                  onChange={(checked) => props.send({type: checked ? 'show' : 'hide', id})}
                />
              </props.ui.SettingsRow>
            )}
          </For>
        </Show>
      </props.ui.SettingsSection>
    </props.ui.SettingsLayout>
  )
}

export function addDevtoolsSettings(
  ctx: Context,
  logo: IconName,
  flight: DevtoolsFlight,
  listed: Readonly<Record<Tab, Accessor<boolean>>>,
): void {
  ctx.add(SettingsPage, {
    id: 'tanstack',
    title: 'TanStack',
    icon: logo,
    entries: [{id: 'devtools-buttons', title: 'TanStack devtools buttons', keywords: SETTINGS_KEYWORDS}],
    render: () => {
      const announced = follow(flight.announced)
      const buttons = follow(flight.state)
      return (
        <DevtoolsSettings
          ui={ctx.ui}
          state={buttons}
          rows={() => readRows(announced(), listed, buttons())}
          send={flight.send}
        />
      )
    },
  })
}
