import RouteIcon from 'lucide-solid/icons/route'
import LayersIcon from 'lucide-solid/icons/layers'
import DatabaseIcon from 'lucide-solid/icons/database'
import {type Accessor, For, type JSX, Show} from 'solid-js'
import * as FlightMachine from './devtools-flight-machine.js'
import {type Announced, findWrapper} from './devtools-wrappers.js'
import {type Context, type IconName, SettingsPage, type Ui} from '@conciv/frontend-plugin-api'
import {type DevtoolsFlight, DevtoolsFlightProvider, useDevtoolsFlight} from './devtools-flight.js'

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
  listed: Readonly<Record<FlightMachine.Tab, Accessor<boolean>>>,
  state: FlightMachine.State,
): readonly Devtool[] {
  return FlightMachine.DEVTOOLS.filter(
    (id) =>
      (findWrapper(announced, id) !== undefined && FlightMachine.TABS[id].some((tab) => listed[tab]())) ||
      state.buttons[id] !== 'untouched',
  )
}

function renderDevtoolTitle(id: Devtool): JSX.Element {
  const product = PRODUCTS[id]
  const Icon = product.icon
  return (
    <span class="inline-flex gap-2 items-center">
      <Icon aria-hidden="true" class="color-faint shrink-0" />
      {product.name}
    </span>
  )
}

function DevtoolsSettings(props: {
  readonly ui: Ui
  readonly listed: Readonly<Record<FlightMachine.Tab, Accessor<boolean>>>
}): JSX.Element {
  const flight = useDevtoolsFlight()
  const rows = () => readRows(flight.announced(), props.listed, flight.state())

  return (
    <props.ui.SettingsLayout title="TanStack">
      <props.ui.SettingsSection title="Devtools buttons">
        <Show
          when={rows().length > 0}
          fallback={<props.ui.SettingsRow title="No TanStack devtools buttons on this page." />}
        >
          <For each={rows()}>
            {(id) => (
              <props.ui.SettingsRow
                id={`${id}-button`}
                title={renderDevtoolTitle(id)}
                description="Off: conciv's tab replaces it."
              >
                <props.ui.Switch
                  label={SWITCH_LABELS[id]}
                  hideLabel
                  checked={!FlightMachine.isHiding(flight.state().buttons[id])}
                  onChange={(checked) => flight.send({type: checked ? 'show' : 'hide', id})}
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
  listed: Readonly<Record<FlightMachine.Tab, Accessor<boolean>>>,
): void {
  ctx.add(SettingsPage, {
    id: 'tanstack',
    title: 'TanStack',
    icon: logo,
    entries: [{id: 'devtools-buttons', title: 'TanStack devtools buttons', keywords: SETTINGS_KEYWORDS}],
    render: () => (
      <DevtoolsFlightProvider flight={flight}>
        <DevtoolsSettings ui={ctx.ui} listed={listed} />
      </DevtoolsFlightProvider>
    ),
  })
}
