import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {createMemo, createSignal, For, Show, type ComponentProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {delegateEvents} from 'solid-js/web'
import {
  AgentRegistryProvider,
  button,
  createAgent,
  createHistory,
  createRegistry,
  useMachine,
  type ObservedChange,
} from '../../src/agent.js'
import {stageChanges} from '../../src/agent/stage.js'
import {describeEntry} from '@conciv/protocol/ui-agent'
import {
  AnchoredListbox,
  CheckboxGroup,
  CheckboxPrimitive,
  Collapsible,
  createListCollection,
  Editable,
  EnvironmentProvider,
  HoverCard,
  PasswordInput,
  Popover,
  Select,
  Slider,
  Splitter,
  Tabs,
  TagsInput,
  TextArea,
  TextField,
  TooltipIconButton,
} from '../../src/ui-kit-system.js'

describe('a kit select reports to the widget registry', () => {
  type ChangeDetails = Parameters<NonNullable<ComponentProps<typeof Select.Root>['onValueChange']>>[1]

  type SelectApi = Parameters<ComponentProps<typeof Select.Context>['children']>[0]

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

  type SliderCommit = Parameters<NonNullable<ComponentProps<typeof Slider.Root>['onValueChangeEnd']>>[1]

  const region = () => page.getByRole('combobox', {name: 'Region'})

  test("the person picks, an app cancels, a parent controls the value, an agent uses the select, history goes back, a callback carries its source, an agent's commit reaches the app once, every key the person types into a field reports as the keyboard, a cut and a paste after a mouse selection report the mouse, as ui-sdk's sourceOf gives a clipboard change, a pick with the keys reports the keyboard, and Escape closing the select reports the escape key from the keyboard", async () => {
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
        actions: ['setOpen', 'setValue', 'clear'],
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

    const [chosen, setChosen] = createStore({region: 'na'})
    const following = mountWithRegistry(() => (
      <Region value={[chosen.region]} onValueChange={(value) => setChosen('region', value[0] ?? '')} />
    ))
    await pick('Europe')
    await expect.element(region()).toHaveTextContent('Europe')
    setChosen('region', 'na')
    await expect.element(region()).toHaveTextContent('North America')
    expect(following.changes.filter((change) => change.key === 'value')).toEqual([
      expect.objectContaining({value: ['eu'], previous: ['na'], source: 'mouse'}),
    ])
    following.unmount()

    const again = mountWithRegistry(() => <Region />)
    await pick('Europe')
    await expect.element(region()).toHaveTextContent('Europe')
    await pick('Europe')
    await expect.element(region()).toHaveAttribute('aria-expanded', 'false')
    expect(again.changes.filter((change) => change.key === 'value')).toEqual([
      expect.objectContaining({value: ['eu'], previous: [], source: 'mouse'}),
    ])
    again.unmount()

    const kept: ChangeDetails[] = []
    const late = mountWithAgent(() => <Region onValueChange={(_value, change) => kept.push(change)} />)
    const lateSet = await late.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(lateSet.ok).toBe(true)
    expect(kept).toEqual([expect.objectContaining({reason: 'imperative', source: 'agent'})])
    expect(kept[0]).not.toHaveProperty('event')
    kept[0]?.cancel()
    await expect.element(region()).toHaveTextContent('North America')
    await pick('Europe')
    await expect.element(region()).toHaveTextContent('Europe')
    expect(kept.at(-1)).toEqual(expect.objectContaining({source: 'mouse'}))
    expect(kept.at(-1)?.event).toBeInstanceOf(Event)
    expect(late.heard.filter((change) => change.key === 'value').map((change) => change.value)).toEqual([
      ['na'],
      ['eu'],
    ])
    late.unmount()

    const plan: {current?: SelectApi} = {}
    const cascading = mountWithAgent(() => (
      <>
        <Region onValueChange={(value) => plan.current?.().setValue(value[0] === 'na' ? ['pro'] : ['free'])} />
        <Region label="Plan" items={plans} placeholder="Choose a plan" api={plan} />
      </>
    ))
    const cascaded = await cascading.agent.act(
      {steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]},
      {callId: 'call-cascade'},
    )
    expect(cascaded.ok).toBe(true)
    await expect.element(page.getByRole('combobox', {name: 'Plan'})).toHaveTextContent('Pro')
    expect(cascading.heard.filter((change) => change.key === 'value')).toEqual([
      expect.objectContaining({label: 'Region', value: ['na'], source: 'agent', callId: 'call-cascade'}),
      expect.objectContaining({label: 'Plan', value: ['pro'], source: 'agent', callId: 'call-cascade'}),
    ])
    cascading.unmount()

    const volume = (props: {
      id?: string
      onValueChange?: () => void
      onCommit: (value: number[], commit: SliderCommit) => void
    }) => (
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
    const committed: number[][] = []
    const commits: SliderCommit[] = []
    const sliding = mountWithAgent(() =>
      volume({
        onCommit: (value, commit) => {
          committed.push(value)
          commits.push(commit)
        },
      }),
    )
    const turned = await sliding.agent.act({steps: [{ref: 'Volume', action: 'setValue', args: [[30]]}]})
    expect(turned.ok).toBe(true)
    await expect.element(page.getByRole('slider', {name: 'Volume'})).toHaveAttribute('aria-valuenow', '30')
    expect(committed).toEqual([[30]])
    await userEvent.tab()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(page.getByRole('slider', {name: 'Volume'})).toHaveAttribute('aria-valuenow', '31')
    expect(commits).toEqual([
      {reason: 'imperative', source: 'agent'},
      {reason: 'step-key', event: expect.any(KeyboardEvent), source: 'keyboard'},
    ])
    expect(commits.map((commit) => `${commit.source} ${commit.reason}`)).toEqual([
      'agent imperative',
      'keyboard step-key',
    ])
    sliding.unmount()

    const numbered = mountWithAgent(() => volume({onCommit: () => undefined}))
    const toNumber = await numbered.agent.act({steps: [{ref: 'Volume', action: 'setValue', args: [45]}]})
    expect(toNumber.ok).toBe(true)
    await expect.element(page.getByRole('slider', {name: 'Volume'})).toHaveAttribute('aria-valuenow', '45')
    numbered.unmount()

    const [topics, setTopics] = createStore<{list: string[]}>({list: []})
    const tagged = mountWithAgent(() => (
      <TagsInput aria-label="Topics" value={topics.list} onValueChange={(value) => setTopics('list', value)} />
    ))
    expect(tagged.agent.snapshot()).toEqual([expect.not.objectContaining({max: expect.anything()})])
    const tagging = await tagged.agent.act({steps: [{ref: 'Topics', action: 'setValue', args: [['react']]}]})
    expect(tagging.ok).toBe(true)
    await expect.element(page.getByText('react')).toBeVisible()
    expect(tagged.agent.snapshot()).toContainEqual(
      expect.objectContaining({
        component: 'token-input',
        label: 'Topics',
        value: ['react'],
        actions: ['setValue', 'insert', 'removeToken', 'clear'],
      }),
    )
    const inserting = await tagged.agent.act({steps: [{ref: 'Topics', action: 'insert', args: ['solid']}]})
    expect(inserting.ok).toBe(true)
    await expect.element(page.getByText('solid')).toBeVisible()
    const removing = await tagged.agent.act({steps: [{ref: 'Topics', action: 'removeToken', args: ['react']}]})
    expect(removing.ok).toBe(true)
    await expect.element(page.getByText('react')).not.toBeInTheDocument()
    const clearing = await tagged.agent.act({steps: [{ref: 'Topics', action: 'clear'}]})
    expect(clearing.ok).toBe(true)
    await expect.element(page.getByText('solid')).not.toBeInTheDocument()
    tagged.unmount()

    const [round, setRound] = createSignal(1)
    const rounds: number[] = []
    const swapped = mountWithAgent(() => (
      <Show when={round()} keyed>
        {(each) => volume({id: 'volume', onValueChange: () => setRound(2), onCommit: () => rounds.push(each)})}
      </Show>
    ))
    await swapped.agent.act({steps: [{ref: 'Volume', action: 'setValue', args: [[40]]}]})
    await expect.element(page.getByRole('slider', {name: 'Volume'})).toHaveAttribute('aria-valuenow', '20')
    expect(rounds).toEqual([])
    swapped.unmount()

    const people = createListCollection({
      items: [
        {value: 'alice', label: 'Alice'},
        {value: 'bob', label: 'Bob'},
      ],
    })
    const inserted: string[] = []
    const mention = mountWithAgent(() => (
      <AnchoredListbox.Root
        anchor={{x: 0, y: 0, width: 0, height: 0}}
        collection={people}
        onSelect={(value) => inserted.push(value)}
        onDismiss={() => undefined}
      >
        <AnchoredListbox.Label>Mention</AnchoredListbox.Label>
        <AnchoredListbox.Content>
          <For each={people.items}>
            {(item) => (
              <AnchoredListbox.Item item={item} name={item.label}>
                <AnchoredListbox.ItemText>{item.label}</AnchoredListbox.ItemText>
              </AnchoredListbox.Item>
            )}
          </For>
        </AnchoredListbox.Content>
      </AnchoredListbox.Root>
    ))
    expect(mention.agent.snapshot()).toContainEqual(
      expect.objectContaining({component: 'listbox', label: 'Mention', actions: ['selectValue']}),
    )
    const chose = await mention.agent.act({steps: [{ref: 'Mention', action: 'selectValue', args: ['alice']}]})
    expect(chose.ok).toBe(true)
    expect(inserted).toEqual(['alice'])
    mention.unmount()

    const [token, setToken] = createStore({value: ''})
    const secretField = mountWithRegistry(() => (
      <PasswordInput aria-label="Token" value={token.value} onValueChange={(value) => setToken('value', value)} />
    ))
    await userEvent.type(page.getByLabelText('Token'), 'hunter2')
    await userEvent.click(page.getByRole('button', {name: /show/i}))
    await expect.element(page.getByRole('textbox', {name: 'Token'})).toHaveValue('hunter2')
    await userEvent.keyboard('!')
    await expect.element(page.getByRole('textbox', {name: 'Token'})).toHaveValue('hunter2!')
    secretField.unmount()

    const [code, setCode] = createStore({value: ''})
    const coded = mountWithAgent(() => (
      <PasswordInput aria-label="Code" value={code.value} onValueChange={(value) => setCode('value', value)} />
    ))
    const typedCode = await coded.agent.act({steps: [{ref: 'Code', action: 'setValue', args: ['s3cret']}]})
    expect(typedCode.ok).toBe(true)
    const shownCode = await coded.agent.act({steps: [{ref: 'Code', action: 'setVisible', args: [true]}]})
    expect(shownCode.ok).toBe(true)
    await expect.element(page.getByRole('textbox', {name: 'Code'})).toHaveValue('s3cret')
    expect(coded.heard.map((change) => `${change.key} ${change.source}`)).toEqual(['value agent', 'visible agent'])
    expect(coded.agent.snapshot().filter((entry) => entry.component === 'password-input')).toEqual([
      {
        ref: 'c1',
        component: 'password-input',
        label: 'Code',
        value: '[redacted]',
        visible: true,
        actions: ['setValue', 'clear', 'setVisible', 'toggleVisible'],
      },
    ])
    coded.unmount()

    const [channels, setChannels] = createStore<{list: string[]}>({list: ['email']})
    const grouped = mountWithAgent(() => (
      <CheckboxGroup
        options={[
          {value: 'email', label: 'Email'},
          {value: 'push', label: 'Push'},
        ]}
        value={channels.list}
        onValueChange={(value) => setChannels('list', value)}
      />
    ))
    const groups = () => grouped.agent.snapshot().filter((entry) => entry.component === 'checkbox' && entry.items)
    expect(groups()).toEqual([
      {
        ref: 'c1',
        component: 'checkbox',
        value: ['email'],
        actions: ['setValue', 'setAll'],
        items: [
          {value: 'email', label: 'Email'},
          {value: 'push', label: 'Push'},
        ],
      },
    ])
    const checkedAll = await grouped.agent.act({steps: [{ref: 'c1', action: 'setAll', args: [true]}]})
    expect(checkedAll.ok).toBe(true)
    await expect.element(page.getByRole('checkbox', {name: 'Push'})).toBeChecked()
    await userEvent.click(page.getByText('Push'))
    await expect.element(page.getByRole('checkbox', {name: 'Push'})).not.toBeChecked()
    const byLabel = await grouped.agent.act({steps: [{ref: 'c1', action: 'setValue', args: [['Push']]}]})
    expect(byLabel.ok).toBe(true)
    await expect.element(page.getByRole('checkbox', {name: 'Email'})).not.toBeChecked()
    await expect.element(page.getByRole('checkbox', {name: 'Push'})).toBeChecked()
    grouped.unmount()

    const [picked, setPicked] = createStore<{list: string[]}>({list: []})
    const seen: boolean[] = []
    const refusing = mountWithRegistry(() => (
      <CheckboxPrimitive.Group value={() => picked.list} onValueChange={(value) => setPicked('list', value)}>
        <CheckboxPrimitive.Root
          value="sms"
          onCheckedChange={(_details, change) => {
            change.cancel()
            seen.push(change.canceled)
          }}
        >
          <CheckboxPrimitive.Label>SMS</CheckboxPrimitive.Label>
          <CheckboxPrimitive.HiddenInput />
        </CheckboxPrimitive.Root>
        <output>Picked: {picked.list.join(', ') || 'none'}</output>
      </CheckboxPrimitive.Group>
    ))
    await userEvent.click(page.getByText('SMS'))
    expect(seen).toEqual([true])
    await expect.element(page.getByRole('status')).toHaveTextContent('Picked: none')
    refusing.unmount()

    const throwing = mountWithAgent(() => (
      <Region
        onValueChange={() => {
          throw new Error('the region service is down')
        }}
      />
    ))
    const thrown = await throwing.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['Europe']}]})
    expect(thrown.error).toEqual({
      step: 0,
      message: 'setValue on Region (c1) didn\'t happen: the app\'s change callback threw "the region service is down".',
    })
    await expect.element(region()).toHaveTextContent('Choose a region')
    throwing.unmount()

    const opened: string[] = []
    const popup = mountWithAgent(() => (
      <Popover.Root>
        <Popover.Trigger onClick={() => opened.push('trigger')}>Open assistant</Popover.Trigger>
        <Popover.Positioner>
          <Popover.Content>
            <Popover.Title>Assistant</Popover.Title>
          </Popover.Content>
        </Popover.Positioner>
      </Popover.Root>
    ))
    const assistant = popup.agent.snapshot().find((entry) => entry.component === 'popover')
    expect(assistant).toEqual(expect.objectContaining({open: false}))
    const pressed = await popup.agent.act({steps: [{ref: assistant?.ref ?? '', action: 'press'}]})
    expect(pressed.ok).toBe(true)
    expect(opened).toEqual(['trigger'])
    await expect.element(page.getByRole('dialog', {name: 'Assistant'})).toBeVisible()
    popup.unmount()

    const card = mountWithAgent(() => (
      <HoverCard trigger="Ada" label="Ada's card">
        Ada Lovelace
      </HoverCard>
    ))
    const ada = card.agent.snapshot().find((entry) => entry.component === 'hover-card')
    const shown = await card.agent.act(
      {steps: [{ref: ada?.ref ?? '', action: 'setOpen', args: [true]}]},
      {callId: 'call-card'},
    )
    expect(shown.ok).toBe(true)
    await expect.element(page.getByRole('group', {name: "Ada's card"})).toBeVisible()
    expect(card.heard).toContainEqual(
      expect.objectContaining({key: 'open', value: true, source: 'agent', callId: 'call-card'}),
    )
    card.unmount()

    const split = mountWithAgent(() => (
      <Splitter.Root panels={[{id: 'files'}, {id: 'editor'}]} defaultSize={[30, 70]}>
        <Splitter.Panel id="files">Files</Splitter.Panel>
        <Splitter.ResizeTrigger id="files:editor" aria-label="Resize files" />
        <Splitter.Panel id="editor">Editor</Splitter.Panel>
      </Splitter.Root>
    ))
    await expect.element(page.getByText('Editor')).toBeVisible()
    const laidOut = await split.agent.act({steps: [{ref: 'c1', action: 'setLayout', args: [[50, 50]]}]})
    expect(laidOut.ok).toBe(true)
    await userEvent.click(page.getByRole('separator', {name: 'Resize files'}))
    await userEvent.keyboard('{ArrowRight}')
    expect(split.heard.map((change) => `${change.key} ${change.source}`)).toEqual(['size agent', 'size keyboard'])
    split.unmount()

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

    const noting = mountWithAgent(() => <TextArea aria-label="Notes" />)
    expect(noting.agent.snapshot()).toEqual([
      {ref: 'c1', component: 'textarea', label: 'Notes', value: '', actions: ['setValue', 'clear']},
    ])
    const noted = await noting.agent.act({steps: [{ref: 'Notes', action: 'setValue', args: ['ship it']}]})
    expect(noted.ok).toBe(true)
    await expect.element(page.getByRole('textbox', {name: 'Notes'})).toHaveValue('ship it')
    noting.unmount()

    const titled = mountWithAgent(() => (
      <Editable.Root defaultValue="Draft">
        <Editable.Label>Title</Editable.Label>
        <Editable.Area>
          <Editable.Input />
          <Editable.Preview />
        </Editable.Area>
      </Editable.Root>
    ))
    expect(titled.agent.snapshot()).toEqual([
      expect.objectContaining({component: 'editable', label: 'Title', actions: ['setValue', 'clear']}),
    ])
    const titleSubmit = await titled.agent.act({steps: [{ref: 'Title', action: 'submit'}]})
    expect(titleSubmit.ok).toBe(false)
    titled.unmount()

    const heardInput: string[] = []
    const held = mountWithAgent(() => (
      <TextField label="Name" value="Ada" onInput={(event) => heardInput.push(event.currentTarget.value)} />
    ))
    const renamed = await held.agent.act({steps: [{ref: 'Name', action: 'setValue', args: ['Grace']}]})
    expect(renamed.ok).toBe(false)
    await expect.element(page.getByRole('textbox', {name: 'Name'})).toHaveValue('Ada')
    expect(heardInput).toEqual([])
    held.unmount()

    const copies: string[] = []
    const marked = mountWithAgent(() => (
      <>
        <TooltipIconButton tooltip="Copy" onClick={() => copies.push('copy')} />
        <PasswordInput aria-label="Pin" value="" onValueChange={() => undefined} />
      </>
    ))
    await expect.element(page.getByRole('button', {name: 'Copy'})).toHaveAttribute('data-scope', 'tooltip')
    await expect.element(page.getByRole('button', {name: 'Copy'})).toHaveAttribute('data-part', 'trigger')
    await expect.element(page.getByLabelText('Pin')).toHaveAttribute('data-scope', 'password-input')
    await expect.element(page.getByLabelText('Pin')).toHaveAttribute('data-part', 'input')
    const copied = await marked.agent.act({steps: [{ref: 'Copy', action: 'press'}]})
    expect(copied.ok).toBe(true)
    expect(copies).toEqual(['copy'])
    marked.unmount()

    const labelled = mountWithRegistry(() => (
      <>
        <label for="email">Email</label>
        <TextField id="email" />
      </>
    ))
    await expect.element(page.getByRole('textbox', {name: 'Email'})).toBeVisible()
    labelled.unmount()

    const pressSources: string[] = []
    function Probe() {
      const service = useMachine({
        machine: button,
        props: {type: 'button', action: (_event, details) => pressSources.push(details.source)},
      })
      const api = createMemo(() => button.connect(service, service.normalize))
      return <button {...api().getRootProps()}>Probe</button>
    }
    const pressing = mountWithRegistry(() => (
      <>
        <Probe />
        <Collapsible.Root>
          <Collapsible.Trigger>More</Collapsible.Trigger>
          <Collapsible.Content>Details</Collapsible.Content>
        </Collapsible.Root>
      </>
    ))
    await userEvent.click(page.getByRole('button', {name: 'Probe'}))
    await userEvent.keyboard('{Enter}')
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect.element(page.getByRole('button', {name: 'More'})).toHaveAttribute('aria-expanded', 'true')
    page
      .getByRole('button', {name: 'Probe'})
      .element()
      .dispatchEvent(new MouseEvent('click', {bubbles: true, composed: true}))
    expect(pressSources).toEqual(['mouse', 'keyboard', 'programmatic'])
    expect(pressing.changes.filter((change) => change.key === 'open').map((change) => change.source)).toEqual([
      'keyboard',
    ])
    pressing.unmount()

    const frame = document.createElement('iframe')
    frame.title = 'Popped-out widget'
    document.body.append(frame)
    const frameDocument = frame.contentDocument
    if (!frameDocument) {
      throw new Error('the iframe has no document')
    }
    delegateEvents(['click', 'keydown'], frameDocument)
    const frameContainer = frameDocument.createElement('div')
    frameDocument.body.append(frameContainer)
    const framed = render(
      () => (
        <EnvironmentProvider value={frameDocument}>
          <Probe />
        </EnvironmentProvider>
      ),
      {container: frameContainer},
    )
    await Promise.resolve()
    pressSources.length = 0
    await userEvent.click(page.frameLocator(page.getByTitle('Popped-out widget')).getByRole('button', {name: 'Probe'}))
    await userEvent.keyboard('{Enter}')
    expect(pressSources).toEqual(['mouse', 'keyboard'])
    framed.unmount()
    frame.remove()

    const projects = createListCollection({
      items: [
        {value: 7, label: 'Apollo'},
        {value: 9, label: 'Gemini'},
      ],
    })
    const projectIds: unknown[] = []
    const numberedSelect = mountWithAgent(() => (
      <Select.Root collection={projects} onValueChange={(details) => projectIds.push(...details.value)}>
        <Select.Label>Project</Select.Label>
        <Select.Control>
          <Select.Trigger>
            <Select.ValueText placeholder="Choose a project" />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content>
            <For each={projects.items}>
              {(item) => (
                <Select.Item item={item}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              )}
            </For>
          </Select.Content>
        </Select.Positioner>
      </Select.Root>
    ))
    const chosenProject = await numberedSelect.agent.act({steps: [{ref: 'Project', action: 'setValue', args: [9]}]})
    expect(chosenProject.ok).toBe(true)
    await expect.element(page.getByRole('combobox', {name: 'Project'})).toHaveTextContent('Gemini')
    expect(projectIds).toEqual([9])
    numberedSelect.unmount()

    const shared = createRegistry()
    const secondHeard: ObservedChange[] = []
    const stops: {second?: () => void} = {}
    const stopFirst = shared.listen({listener: () => stops.second?.()})
    stops.second = shared.listen({listener: (change) => secondHeard.push(change)})
    const unmountShared = mountInShadow(() => (
      <AgentRegistryProvider registry={shared}>
        <Region />
      </AgentRegistryProvider>
    ))
    await pick('Europe')
    await expect.element(region()).toHaveTextContent('Europe')
    expect(secondHeard).toEqual([])
    stopFirst()
    unmountShared()

    const leftWidget = mountWithRegistry(() => <Region label="Left" />)
    const innerChanges: ObservedChange[] = []
    const inner = createRegistry()
    const stopInner = inner.listen({listener: (change) => innerChanges.push(change)})
    const rightWidget = mountWithRegistry(() => (
      <>
        <Region label="Right" />
        <AgentRegistryProvider registry={inner}>
          <Region label="Inner" />
        </AgentRegistryProvider>
      </>
    ))
    await pick('Europe', 'Left')
    await userEvent.click(page.getByRole('combobox', {name: 'Right'}))
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await expect.element(page.getByRole('combobox', {name: 'Right'})).toHaveAttribute('aria-expanded', 'false')
    await pick('North America', 'Inner')
    const valueSources = (changes: ObservedChange[]) =>
      changes.filter((change) => change.key === 'value').map((change) => change.source)
    expect(valueSources(leftWidget.changes)).toEqual(['mouse'])
    expect(valueSources(rightWidget.changes)).toEqual(['keyboard'])
    expect(valueSources(innerChanges)).toEqual(['mouse'])
    stopInner()
    rightWidget.unmount()
    leftWidget.unmount()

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
