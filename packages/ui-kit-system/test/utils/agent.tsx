import {delegateEvents} from 'solid-js/web'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {type ComponentProps, createMemo, createSignal, For, type JSX, Show} from 'solid-js'
import {Button, createListCollection, Empty, EnvironmentProvider, Select, Slider, Tooltip} from '../../src/index.js'
import {
  AgentRegistryProvider,
  button,
  createAgent,
  createRegistry,
  type ObservedChange,
  useMachine,
} from '../../src/agent.js'

export type ChangeDetails = Parameters<NonNullable<ComponentProps<typeof Select.Root>['onValueChange']>>[1]

export type SelectApi = Parameters<ComponentProps<typeof Select.Context>['children']>[0]

export const regions = createListCollection({
  items: [
    {value: 'eu', label: 'Europe'},
    {value: 'na', label: 'North America'},
  ],
})

export const plans = createListCollection({
  items: [
    {value: 'free', label: 'Free'},
    {value: 'pro', label: 'Pro'},
  ],
})

export function Region(props: {
  label?: string
  items?: typeof regions
  placeholder?: string
  value?: string[]
  defaultValue?: string[]
  onValueChange?: (value: string[], change: ChangeDetails) => void
  api?: {current?: SelectApi}
}) {
  const items = () => props.items ?? regions
  return (
    <Select.Root
      collection={items()}
      value={props.value}
      defaultValue={props.defaultValue}
      onValueChange={(details, change) => props.onValueChange?.(details.value, change)}
    >
      <Select.Label>{props.label ?? 'Region'}</Select.Label>
      <Select.Context>
        {(api) => {
          if (props.api) {
            props.api.current = api
          }
          return null
        }}
      </Select.Context>
      <Select.Control>
        <Select.Trigger>
          <Select.ValueText placeholder={props.placeholder ?? 'Choose a region'} />
        </Select.Trigger>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          <For each={items().items}>
            {(item) => (
              <Select.Item item={item}>
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            )}
          </For>
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  )
}

export function mountInShadow(ui: () => JSX.Element) {
  const host = document.createElement('div')
  document.body.append(host)
  const shadow = host.attachShadow({mode: 'open'})
  const container = document.createElement('div')
  shadow.append(container)
  const {unmount} = render(() => <EnvironmentProvider value={shadow}>{ui()}</EnvironmentProvider>, {container})
  return () => {
    unmount()
    host.remove()
  }
}

export function mountInFrame(ui: () => JSX.Element) {
  const frame = document.createElement('iframe')
  frame.title = 'Popped-out widget'
  document.body.append(frame)
  const frameDocument = frame.contentDocument
  if (!frameDocument) {
    throw new Error('the iframe has no document')
  }
  delegateEvents(['click', 'keydown'], frameDocument)
  const container = frameDocument.createElement('div')
  frameDocument.body.append(container)
  const {unmount} = render(() => <EnvironmentProvider value={frameDocument}>{ui()}</EnvironmentProvider>, {container})
  return () => {
    unmount()
    frame.remove()
  }
}

export function mountWithRegistry(ui: () => JSX.Element) {
  const registry = createRegistry()
  const changes: ObservedChange[] = []
  const stop = registry.listen({listener: (change) => changes.push(change)})
  const unmount = mountInShadow(() => <AgentRegistryProvider registry={registry}>{ui()}</AgentRegistryProvider>)
  return {
    changes,
    unmount: () => {
      stop()
      unmount()
    },
  }
}

export async function pick(label: string, name = 'Region') {
  await userEvent.click(page.getByRole('combobox', {name}))
  await userEvent.click(page.getByRole('option', {name: label}))
}

export function mountThroughSlot({around, ui}: {around: string; ui: () => JSX.Element}) {
  const registry = createRegistry()
  const {agent} = createAgent({registry})
  const host = document.createElement('div')
  document.body.append(host)
  const shadow = host.attachShadow({mode: 'open'})
  const wrapping = document.createElement('div')
  wrapping.setAttribute('data-agent-confirm', around)
  wrapping.append(document.createElement('slot'))
  shadow.append(wrapping)
  const container = document.createElement('div')
  host.append(container)
  const {unmount} = render(() => <AgentRegistryProvider registry={registry}>{ui()}</AgentRegistryProvider>, {container})
  return {
    agent,
    unmount: () => {
      unmount()
      agent.destroy()
      host.remove()
    },
  }
}

export function mountWithAgent(ui: () => JSX.Element) {
  const registry = createRegistry()
  const {agent, guarded} = createAgent({registry})
  const heard: ObservedChange[] = []
  const stop = agent.subscribe((change) => heard.push(change))
  const unmount = mountInShadow(() => <AgentRegistryProvider registry={registry}>{ui()}</AgentRegistryProvider>)
  return {
    agent,
    guarded,
    heard,
    unmount: () => {
      stop()
      agent.destroy()
      unmount()
    },
  }
}

export type SliderCommit = Parameters<NonNullable<ComponentProps<typeof Slider.Root>['onValueChangeEnd']>>[1]

export const region = () => page.getByRole('combobox', {name: 'Region'})

export function volume(props: {
  id?: string
  onValueChange?: () => void
  onCommit: (value: number[], commit: SliderCommit) => void
}) {
  return (
    <Slider.Root
      id={props.id}
      defaultValue={[20]}
      onValueChange={() => props.onValueChange?.()}
      onValueChangeEnd={(details, commit) => props.onCommit(details.value, commit)}
    >
      <Slider.Label>Volume</Slider.Label>
      <Slider.Control>
        <Slider.Track>
          <Slider.Range />
        </Slider.Track>
        <Slider.Thumb index={0} />
      </Slider.Control>
    </Slider.Root>
  )
}

export function Probe(props: {name?: string; onPress: (source: string) => void}) {
  const service = useMachine({
    machine: button,
    props: {type: 'button', action: (_event, details) => props.onPress(details.source)},
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return <button {...api().getRootProps()}>{props.name ?? 'Probe'}</button>
}

export function EmptyLogs(props: {onPress: (heard: string) => void}) {
  return (
    <Empty.Root>
      <Empty.Header>
        <Empty.Title>No logs match these filters</Empty.Title>
      </Empty.Header>
      <Empty.Content>
        <Button size="sm" onClick={() => props.onPress('Clear filters')}>
          Clear filters
        </Button>
        <Probe name="Show last 7 days" onPress={props.onPress} />
      </Empty.Content>
    </Empty.Root>
  )
}

export function CopyForm(props: {onCopy: () => void; onSubmit: () => void}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        props.onSubmit()
      }}
    >
      <Tooltip.Root>
        <Tooltip.Trigger
          asChild={(triggerProps) => (
            <Button {...triggerProps({onClick: () => props.onCopy()})} type="submit" aria-label="Copy" />
          )}
        />
        <Tooltip.Content>Copy</Tooltip.Content>
      </Tooltip.Root>
    </form>
  )
}

const CLIPBOARD_ACTIONS = [
  {label: 'Copy', key: 'C'},
  {label: 'Paste', key: 'P'},
]

export function ClipboardToolbar() {
  const [shown, setShown] = createSignal(true)
  return (
    <Tooltip.Provider>
      <div
        onKeyDown={(event) => {
          if (event.key === 'Delete') setShown(false)
        }}
      >
        <p>Clipboard</p>
        <Show when={shown()} fallback={<p>Toolbar removed</p>}>
          <For each={CLIPBOARD_ACTIONS}>
            {(action) => (
              <Tooltip.Root>
                <Tooltip.Trigger
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="icon" aria-label={action.label}>
                      {action.key}
                    </Button>
                  )}
                />
                <Tooltip.Content>{action.label}</Tooltip.Content>
              </Tooltip.Root>
            )}
          </For>
        </Show>
      </div>
    </Tooltip.Provider>
  )
}
