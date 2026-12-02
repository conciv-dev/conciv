import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {For, type ComponentProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  AgentRegistryProvider,
  createAgent,
  createHistory,
  createRegistry,
  describeEntry,
  stageChanges,
  type ObservedChange,
} from '../../src/agent.js'
import {createListCollection, EnvironmentProvider, Select, Tabs, TextField} from '../../src/ui-kit-system.js'

describe('a kit select reports to the widget registry', () => {
  type ChangeDetails = Parameters<NonNullable<ComponentProps<typeof Select.Root>['onValueChange']>>[1]

  const regions = createListCollection({
    items: [
      {value: 'eu', label: 'Europe'},
      {value: 'na', label: 'North America'},
    ],
  })

  const plans = createListCollection({
    items: [
      {value: 'free', label: 'Free'},
      {value: 'pro', label: 'Pro'},
    ],
  })

  function Region(props: {
    label?: string
    items?: typeof regions
    placeholder?: string
    value?: string[]
    defaultValue?: string[]
    onValueChange?: (value: string[], change: ChangeDetails) => void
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

  function mountInShadow(ui: () => JSX.Element) {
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

  function mountWithRegistry(ui: () => JSX.Element) {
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

  async function pick(label: string, name = 'Region') {
    await userEvent.click(page.getByRole('combobox', {name}))
    await userEvent.click(page.getByRole('option', {name: label}))
  }

  function mountWithAgent(ui: () => JSX.Element) {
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

  const region = () => page.getByRole('combobox', {name: 'Region'})

  test("the person picks, an app cancels, a parent controls the value, an agent uses the select, history goes back, every key the person types into a field reports as the keyboard, a cut and a paste after a mouse selection report the mouse, as ui-sdk's sourceOf gives a clipboard change, a pick with the keys reports the keyboard, and Escape closing the select reports the escape key from the keyboard", async () => {
    const plain = mountWithRegistry(() => <Region />)
    await pick('Europe')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveTextContent('Europe')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveAttribute('aria-expanded', 'false')
    expect(plain.changes).toEqual([
      expect.objectContaining({key: 'open', value: true, source: 'mouse'}),
      expect.objectContaining({key: 'value', value: ['eu'], previous: [], source: 'mouse', label: 'Region'}),
      expect.objectContaining({key: 'open', value: false, source: 'mouse'}),
    ])
    plain.unmount()

    const canceling = mountWithRegistry(() => (
      <Region
        defaultValue={['eu']}
        onValueChange={(value, change) => {
          if (value[0] === 'na') {
            change.cancel()
          }
        }}
      />
    ))
    await pick('North America')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveAttribute('aria-expanded', 'false')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveTextContent('Europe')
    expect(canceling.changes.at(-1)).toEqual(expect.objectContaining({key: 'open', value: false}))
    expect(canceling.changes.filter((change) => change.key === 'value')).toEqual([])
    canceling.unmount()

    const outside = mountInShadow(() => <Region />)
    await pick('Europe')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveTextContent('Europe')
    outside()

    const [parent, setParent] = createStore({region: 'eu'})
    const controlled = mountWithRegistry(() => <Region value={[parent.region]} onValueChange={() => undefined} />)
    setParent('region', 'na')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveTextContent('North America')
    expect(controlled.changes).toEqual([])
    await pick('Europe')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveAttribute('aria-expanded', 'false')
    await expect.element(page.getByRole('combobox', {name: 'Region'})).toHaveTextContent('North America')
    expect(controlled.changes.filter((change) => change.key === 'value')).toEqual([
      expect.objectContaining({key: 'value', value: ['eu'], previous: ['na'], source: 'mouse'}),
    ])
    controlled.unmount()

    const used = mountWithAgent(() => <Region />)
    expect(used.agent.snapshot()).toEqual([
      {
        ref: 'c1',
        component: 'select',
        label: 'Region',
        open: false,
        value: [],
        actions: ['setOpen', 'setValue', 'clearValue'],
        items: [
          {value: 'eu', label: 'Europe'},
          {value: 'na', label: 'North America'},
        ],
      },
    ])
    const asia = await used.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['Asia']}]})
    expect(asia.ok).toBe(false)
    expect(asia.error).toEqual({step: 0, message: 'No item "Asia" in Region (c1).'})
    const press = await used.agent.act({steps: [{ref: 'Region', action: 'press'}]})
    expect(press.error).toEqual({step: 0, message: 'select c1 has nothing to press now.'})
    const set = await used.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(set.ok).toBe(true)
    await expect.element(region()).toHaveTextContent('North America')
    expect(used.heard).toContainEqual(expect.objectContaining({key: 'value', value: ['na'], source: 'agent'}))
    await pick('Europe')
    await expect.element(region()).toHaveTextContent('Europe')
    expect(used.heard.filter((change) => change.key === 'value').at(-1)).toEqual(
      expect.objectContaining({value: ['eu'], source: 'mouse'}),
    )
    expect(await used.agent.query({within: 'Region', text: 'eur'})).toEqual([
      expect.objectContaining({ref: 'c1', items: [{value: 'eu', label: 'Europe'}]}),
    ])
    used.unmount()

    const ignored = mountWithAgent(() => <Region value={[]} onValueChange={() => undefined} />)
    const ignoredSet = await ignored.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(ignoredSet.error).toEqual({step: 0, message: "setValue on Region (c1) didn't take: it is still []."})
    await expect.element(region()).toHaveTextContent('Choose a region')
    ignored.unmount()

    const refused = mountWithAgent(() => <Region onValueChange={(_value, change) => change.cancel()} />)
    const refusedSet = await refused.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(refusedSet.error).toEqual({step: 0, message: "setValue on Region (c1) didn't take: it is still []."})
    await expect.element(region()).toHaveTextContent('Choose a region')
    refused.unmount()

    const recorded = mountWithAgent(() => (
      <>
        <Region />
        <Region label="Plan" items={plans} placeholder="Choose a plan" />
        <Tabs.Root defaultValue="general">
          <Tabs.List>
            <Tabs.Trigger value="general">General</Tabs.Trigger>
            <Tabs.Trigger value="billing">Billing</Tabs.Trigger>
            <Tabs.Trigger value="team">Team</Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
      </>
    ))
    const history = createHistory({agent: recorded.agent, guarded: recorded.guarded})
    const moved = await recorded.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(moved.ok).toBe(true)
    const movedBack = await recorded.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['Europe']}]})
    expect(movedBack.ok).toBe(true)
    await expect.element(region()).toHaveTextContent('Europe')
    await pick('Pro', 'Plan')
    await expect.element(page.getByRole('combobox', {name: 'Plan'})).toHaveTextContent('Pro')
    expect(history.entries().map((entry) => entry.source)).toEqual(['agent', 'agent', 'mouse'])
    const [first, second] = history.entries()
    expect(first && describeEntry(first)).toBe('Agent set Region to na')
    expect(second).toEqual(expect.objectContaining({value: ['eu'], previous: ['na']}))
    expect(await history.undoSource('agent')).toEqual([])
    await expect.element(region()).toHaveTextContent('Choose a region')
    await expect.element(page.getByRole('combobox', {name: 'Plan'})).toHaveTextContent('Pro')
    const staged = await stageChanges(recorded.agent, [{ref: 'Plan', value: 'Free'}])
    expect(staged.applied).toEqual([expect.objectContaining({key: 'value', before: ['pro']})])
    await expect.element(page.getByRole('combobox', {name: 'Plan'})).toHaveTextContent('Free')
    expect(await staged.revert()).toEqual([])
    await expect.element(page.getByRole('combobox', {name: 'Plan'})).toHaveTextContent('Pro')
    await userEvent.click(page.getByRole('tab', {name: 'Billing'}))
    await userEvent.click(page.getByRole('tab', {name: 'Team'}))
    await expect.element(page.getByRole('tab', {name: 'Team'})).toHaveAttribute('aria-selected', 'true')
    expect(history.entries().slice(-2)).toEqual([
      expect.objectContaining({key: 'value', value: 'billing', previous: 'general', source: 'mouse'}),
      expect.objectContaining({key: 'value', value: 'team', previous: 'billing', source: 'mouse'}),
    ])
    history.destroy()
    recorded.unmount()

    const typing = mountWithRegistry(() => <TextField label="Note" />)
    await userEvent.type(page.getByRole('textbox', {name: 'Note'}), 'ship it')
    await expect.element(page.getByRole('textbox', {name: 'Note'})).toHaveValue('ship it')
    const typedSources = typing.changes.filter((change) => change.key === 'value').map((change) => change.source)
    expect(typedSources).toContain('keyboard')
    expect(typedSources.filter((source) => source !== 'keyboard')).toEqual([])
    await userEvent.tripleClick(page.getByRole('textbox', {name: 'Note'}))
    await userEvent.cut()
    await expect.element(page.getByRole('textbox', {name: 'Note'})).toHaveValue('')
    await userEvent.paste()
    await expect.element(page.getByRole('textbox', {name: 'Note'})).toHaveValue('ship it')
    const clipboardSources = typing.changes
      .filter((change) => change.key === 'value')
      .map((change) => change.source)
      .slice(typedSources.length)
    expect(clipboardSources).toEqual(['mouse', 'mouse'])
    typing.unmount()

    const keyed = mountWithRegistry(() => <Region />)
    await userEvent.click(region())
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await expect.element(region()).toHaveAttribute('aria-expanded', 'false')
    expect(keyed.changes.filter((change) => change.key === 'value').map((change) => change.source)).toEqual([
      'keyboard',
    ])
    keyed.unmount()

    const escaped = mountWithRegistry(() => <Region />)
    await userEvent.click(region())
    await expect.element(region()).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    await expect.element(region()).toHaveAttribute('aria-expanded', 'false')
    expect(escaped.changes.at(-1)).toEqual(
      expect.objectContaining({key: 'open', value: false, reason: 'escape-key', source: 'keyboard'}),
    )
    escaped.unmount()
  })
})
