import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {createSignal, For, Show} from 'solid-js'
import {createStore} from 'solid-js/store'
import {AgentRegistryProvider, createHistory, createRegistry, type ObservedChange} from '../../src/agent.js'
import {describeEntry} from '@conciv/protocol/ui-agent'
import {
  AnchoredListbox,
  CheckboxGroup,
  CheckboxPrimitive,
  ColorPicker,
  Collapsible,
  Combobox,
  createListCollection,
  Editable,
  FieldShell,
  HoverCard,
  NumberInput,
  PasswordInput,
  Popover,
  Select,
  Splitter,
  Tabs,
  TagsInput,
  TextArea,
  TextField,
  TooltipIconButton,
} from '../../src/ui-kit-system.js'
import {
  ClipboardToolbar,
  mountInFrame,
  mountInShadow,
  mountWithAgent,
  mountWithRegistry,
  pick,
  plans,
  Probe,
  Region,
  region,
  regions,
  volume,
  EmptyLogs,
  type ChangeDetails,
  type SelectApi,
  type SliderCommit,
} from '../utils/agent.js'

describe('the person changes a select', () => {
  test('the person picks, an app cancels, a parent controls and follows the value, the same pick twice is one change, an app whose callback threw once hears its next change, and keys and Escape report the keyboard', async () => {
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
    const keyed = mountWithRegistry(() => <Region />)
    await userEvent.click(region())
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await expect.element(region()).toHaveAttribute('aria-expanded', 'false')
    expect(keyed.changes.filter((change) => change.key === 'value').map((change) => change.source)).toEqual([
      'keyboard',
    ])
    keyed.unmount()

    const api: {current?: SelectApi} = {}
    const failures = {left: 1}
    const heardApp: string[][] = []
    const flaky = mountWithRegistry(() => (
      <Region
        api={api}
        onValueChange={(value) => {
          heardApp.push(value)
          if (failures.left-- > 0) {
            throw new Error('the region service is down')
          }
        }}
      />
    ))
    const reported: string[] = []
    const report = (event: ErrorEvent) => reported.push(event.message)
    window.addEventListener('error', report)
    api.current?.().setValue(['na'])
    await expect.poll(() => reported).toEqual([expect.stringContaining('the region service is down')])
    window.removeEventListener('error', report)
    api.current?.().setValue(['na'])
    await expect.element(region()).toHaveTextContent('North America')
    expect(heardApp).toEqual([['na'], ['na']])
    expect(flaky.changes.filter((change) => change.key === 'value')).toEqual([
      expect.objectContaining({value: ['na'], previous: [], source: 'programmatic'}),
    ])
    flaky.unmount()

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

describe('an agent uses a select', () => {
  test('the agent reads the select, is told what it cannot do, sets a value that a cascading callback carries, the person picks after it, and the agent clears it with null', async () => {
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
    const cleared = await used.agent.act({steps: [{ref: 'Region', action: 'setValue', args: [null]}]})
    expect(cleared.ok).toBe(true)
    await expect.element(region()).toHaveTextContent('Choose a region')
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
    const kept: ChangeDetails[] = []
    const late = mountWithAgent(() => <Region onValueChange={(_value, change) => kept.push(change)} />)
    const lateSet = await late.agent.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})
    expect(lateSet.ok).toBe(true)
    expect(kept).toEqual([expect.objectContaining({reason: 'imperative', source: 'agent'})])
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
          <Select.Trigger class="w-full">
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
  })
})

describe('the history of agent and person changes', () => {
  test('the agent reads tabs as items, the agent and the person change a select and tabs, and undoing the agent puts back what it changed', async () => {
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
    const tabs = recorded.agent.snapshot().find((entry) => entry.component === 'tabs')
    expect(tabs).not.toHaveProperty('buttons')
    expect(tabs).toEqual(
      expect.objectContaining({
        value: 'general',
        items: [
          {value: 'general', label: 'General'},
          {value: 'billing', label: 'Billing'},
          {value: 'team', label: 'Team'},
        ],
      }),
    )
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
    await userEvent.click(page.getByRole('tab', {name: 'Billing'}))
    await userEvent.click(page.getByRole('tab', {name: 'Team'}))
    await expect.element(page.getByRole('tab', {name: 'Team'})).toHaveAttribute('aria-selected', 'true')
    expect(history.entries().slice(-2)).toEqual([
      expect.objectContaining({key: 'value', value: 'billing', previous: 'general', source: 'mouse'}),
      expect.objectContaining({key: 'value', value: 'team', previous: 'billing', source: 'mouse'}),
    ])
    history.destroy()
    recorded.unmount()
  })
})

describe('a number input and a color picker report what they hold', () => {
  test('the agent reads a quantity, the person types one and leaves it, the agent sets a color, and both changes carry a number and a hex color as the snapshot shows them', async () => {
    const [quantity, setQuantity] = createSignal<number | undefined>(3)
    const [color, setColor] = createSignal('#0ea5e9')
    const colors: string[] = []
    const changed = mountWithAgent(() => (
      <>
        <NumberInput aria-label="Quantity" value={quantity()} onValueChange={setQuantity} />
        <ColorPicker
          value={color()}
          onValueChange={(next) => {
            colors.push(next)
            setColor(next)
          }}
        />
      </>
    ))
    expect(changed.agent.snapshot()).toContainEqual(expect.objectContaining({label: 'Quantity', value: 3}))
    await userEvent.fill(page.getByRole('spinbutton', {name: 'Quantity'}), '5')
    await expect.element(page.getByRole('spinbutton', {name: 'Quantity'})).toHaveValue('5')
    await userEvent.tab()
    expect(changed.heard).toContainEqual(expect.objectContaining({key: 'value', value: 5, previous: 3}))
    const recolored = await changed.agent.act({steps: [{ref: 'c2', action: 'setValue', args: ['#22c55e']}]})
    expect(recolored.ok).toBe(true)
    expect(colors).toEqual(['#22C55E'])
    expect(changed.heard.at(-1)).toEqual(
      expect.objectContaining({
        component: 'color-picker',
        value: expect.stringMatching(/^#22c55e$/i),
        previous: expect.stringMatching(/^#0ea5e9$/i),
      }),
    )
    expect(changed.agent.snapshot()).toContainEqual(
      expect.objectContaining({component: 'color-picker', value: expect.stringMatching(/^#22c55e$/i)}),
    )
    changed.unmount()
  })
})

describe('an agent moves a slider', () => {
  test('the agent sets the volume and is told an endless one is not a number, the app hears each commit once, and a slider remounted mid-change commits nothing', async () => {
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
    sliding.unmount()

    const numbered = mountWithAgent(() => volume({onCommit: () => undefined}))
    const toNumber = await numbered.agent.act({steps: [{ref: 'Volume', action: 'setValue', args: [45]}]})
    expect(toNumber.ok).toBe(true)
    await expect.element(page.getByRole('slider', {name: 'Volume'})).toHaveAttribute('aria-valuenow', '45')
    const endless = await numbered.agent.act({steps: [{ref: 'Volume', action: 'setValue', args: [Infinity]}]})
    expect(endless.error).toEqual({step: 0, message: 'setValue on Volume (c1) takes a number.'})
    numbered.unmount()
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
  })
})

describe('an agent edits tags', () => {
  test('the agent sets, inserts, removes and clears topics', async () => {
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
  })
})

describe('an agent searches a combobox', () => {
  test('the agent types a query that names no item into a closed combobox, and sees and hears the query the person types', async () => {
    const searched = mountWithAgent(() => (
      <Combobox.Root collection={regions}>
        <Combobox.Label>Country</Combobox.Label>
        <Combobox.Control>
          <Combobox.Input />
        </Combobox.Control>
        <Combobox.Positioner>
          <Combobox.Content>
            <For each={regions.items}>
              {(item) => (
                <Combobox.Item item={item}>
                  <Combobox.ItemText>{item.label}</Combobox.ItemText>
                </Combobox.Item>
              )}
            </For>
          </Combobox.Content>
        </Combobox.Positioner>
      </Combobox.Root>
    ))
    const typed = await searched.agent.act({steps: [{ref: 'Country', action: 'setQuery', args: ['Unw']}]})
    expect(typed.ok).toBe(true)
    await expect.element(page.getByRole('combobox', {name: 'Country'})).toHaveValue('Unw')
    await userEvent.clear(page.getByRole('combobox', {name: 'Country'}))
    await userEvent.type(page.getByRole('combobox', {name: 'Country'}), 'Fra')
    expect(searched.agent.snapshot()).toEqual([expect.objectContaining({label: 'Country', query: 'Fra'})])
    expect(searched.heard.filter((change) => change.key === 'query').at(-1)).toEqual(
      expect.objectContaining({value: 'Fra', source: 'keyboard'}),
    )
    searched.unmount()
  })
})

describe('an agent picks from an anchored listbox', () => {
  test('the agent selects a mention and the app inserts it', async () => {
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
  })
})

describe('a password input', () => {
  test('the person types and shows a token, and the agent sets and shows a code that its snapshot redacts', async () => {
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
  })
})

describe('a checkbox group', () => {
  test('the agent checks all and picks by label, is told a group takes a list, and an app that cancels keeps the person from checking', async () => {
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
    const emptied = await grouped.agent.act({steps: [{ref: 'c1', action: 'setValue', args: [null]}]})
    expect(emptied.error).toEqual({step: 0, message: expect.stringContaining('takes a list, not null.')})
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
  })
})

describe('an agent opens overlays and resizes panels', () => {
  test('the agent opens a popover, one whose trigger child overrides its part, and a hover card and lays out a splitter, is told a panel that cannot collapse and one it does not have changed nothing, and the person then moves it', async () => {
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

    const reversed = mountWithAgent(() => (
      <Popover.Root>
        <Popover.Trigger
          asChild={(props) => (
            <button {...props()} data-scope="button" data-part="root">
              Open helper
            </button>
          )}
        />
        <Popover.Positioner>
          <Popover.Content>
            <Popover.Title>Helper</Popover.Title>
          </Popover.Content>
        </Popover.Positioner>
      </Popover.Root>
    ))
    const helper = reversed.agent.snapshot().find((entry) => entry.component === 'popover')
    const pressedReversed = await reversed.agent.act({steps: [{ref: helper?.ref ?? '', action: 'press'}]})
    expect(pressedReversed.ok).toBe(true)
    await expect.element(page.getByRole('dialog', {name: 'Helper'})).toBeVisible()
    expect(reversed.agent.snapshot()).toEqual([expect.objectContaining({component: 'popover', label: 'Helper'})])
    reversed.unmount()

    const card = mountWithAgent(() => (
      <HoverCard.Root>
        <HoverCard.Trigger aria-label="Ada's card">Ada</HoverCard.Trigger>
        <HoverCard.Content aria-label="Ada's card" role="group">
          Ada Lovelace
        </HoverCard.Content>
      </HoverCard.Root>
    ))
    const ada = card.agent.snapshot().find((entry) => entry.component === 'hover-card')
    const textual = await card.agent.act({steps: [{ref: ada?.ref ?? '', action: 'setOpen', args: ['false']}]})
    expect(textual.error).toEqual({step: 0, message: expect.stringContaining('takes true or false, not "false".')})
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
    const typedLayout = await split.agent.act({steps: [{ref: 'c1', action: 'setLayout', args: ['60,40']}]})
    expect(typedLayout.ok).toBe(true)
    expect(split.heard.at(-1)).toEqual(expect.objectContaining({value: [60, 40], source: 'agent'}))
    const panes = split.agent.snapshot()[0]
    expect(panes).toEqual(expect.objectContaining({layout: [60, 40]}))
    expect(panes).not.toHaveProperty('size')
    const fixed = await split.agent.act({steps: [{ref: 'c1', action: 'collapse', args: ['files']}]})
    expect(fixed.error).toEqual({
      step: 0,
      message: expect.stringContaining('collapse on Resize files (c1) changed nothing'),
    })
    const nowhere = await split.agent.act({steps: [{ref: 'c1', action: 'expand', args: ['preview']}]})
    expect(nowhere.error).toEqual({
      step: 0,
      message: expect.stringContaining('expand on Resize files (c1) changed nothing'),
    })
    await userEvent.click(page.getByRole('separator', {name: 'Resize files'}))
    await userEvent.keyboard('{ArrowRight}')
    expect(split.heard.map((change) => `${change.key} ${change.source}`)).toEqual([
      'layout agent',
      'layout agent',
      'layout keyboard',
    ])
    split.unmount()
  })
})

describe('text fields', () => {
  test('the person types, cuts and pastes, the agent fills a textarea and fields whose parent owns the value, and an editable or a field whose parent keeps its value refuses the agent', async () => {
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
    expect(heardInput).toEqual(['Grace'])
    held.unmount()
    const [form, setForm] = createStore({name: 'Ada', summary: ''})
    const owned = mountWithAgent(() => (
      <>
        <TextField label="Name" value={form.name} onInput={(event) => setForm('name', event.currentTarget.value)} />
        <TextArea
          aria-label="Summary"
          value={form.summary}
          onInput={(event) => setForm('summary', event.currentTarget.value)}
        />
      </>
    ))
    const filled = await owned.agent.act({
      steps: [
        {ref: 'Name', action: 'setValue', args: ['Grace']},
        {ref: 'Summary', action: 'setValue', args: ['Wrote the first program']},
      ],
    })
    expect(filled.ok).toBe(true)
    expect(form).toEqual({name: 'Grace', summary: 'Wrote the first program'})
    await expect.element(page.getByRole('textbox', {name: 'Name'})).toHaveValue('Grace')
    await expect.element(page.getByRole('textbox', {name: 'Summary'})).toHaveValue('Wrote the first program')
    owned.unmount()
    const labelled = mountWithRegistry(() => (
      <>
        <label for="email">Email</label>
        <TextField id="email" />
      </>
    ))
    await expect.element(page.getByRole('textbox', {name: 'Email'})).toBeVisible()
    labelled.unmount()
  })
})

describe('a field with an error', () => {
  test('the agent sees a field only while it shows an error, named by its label and carrying the error', async () => {
    const [error, setError] = createSignal<string>()
    const checked = mountWithAgent(() => (
      <FieldShell label="Email" error={error()}>
        <TextField value="ada@" />
      </FieldShell>
    ))
    await expect.element(page.getByRole('textbox', {name: 'Email'})).toBeVisible()
    expect(checked.agent.snapshot().filter((entry) => entry.component === 'field')).toEqual([])
    setError('Enter a full email address')
    await expect.element(page.getByText('Enter a full email address')).toBeVisible()
    expect(checked.agent.snapshot().filter((entry) => entry.component === 'field')).toEqual([
      expect.objectContaining({label: 'Email', errors: ['Enter a full email address']}),
    ])
    checked.unmount()
  })
})

describe('buttons report how they were pressed', () => {
  test('the agent presses a tooltip submit button and its form submits, and the actions of an empty state by their names, and a press by mouse, keyboard, script, the agent or in a popped-out window reports its source, and a press whose action throws fails the agent step, and a tooltip group whose buttons leave while one shows its tooltip lets the page go on without it', async () => {
    const copies: string[] = []
    const marked = mountWithAgent(() => (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          copies.push('submit')
        }}
      >
        <TooltipIconButton tooltip="Copy" type="submit" onClick={() => copies.push('copy')} />
      </form>
    ))
    const copied = await marked.agent.act({steps: [{ref: 'Copy', action: 'press'}]})
    expect(copied.ok).toBe(true)
    expect(copies).toEqual(['copy', 'submit'])
    marked.unmount()
    const pressSources: string[] = []
    const pressing = mountWithRegistry(() => (
      <>
        <Probe onPress={(source) => pressSources.push(source)} />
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
    const agentPressing = mountWithAgent(() => <EmptyLogs onPress={(heard) => pressSources.push(heard)} />)
    const cleared = await agentPressing.agent.act({steps: [{ref: 'Clear filters', action: 'press'}]})
    const agentPressed = await agentPressing.agent.act({steps: [{ref: 'Show last 7 days', action: 'press'}]})
    expect([cleared.ok, agentPressed.ok]).toEqual([true, true])
    expect(pressSources).toEqual(['mouse', 'keyboard', 'programmatic', 'Clear filters', 'agent'])
    agentPressing.unmount()
    const failing = mountWithAgent(() => (
      <Probe
        onPress={() => {
          throw new Error('the copy service is down')
        }}
      />
    ))
    const failed = await failing.agent.act({
      steps: [
        {ref: 'Probe', action: 'press'},
        {ref: 'Probe', action: 'press'},
      ],
    })
    expect(failed.error).toEqual({step: 0, message: expect.stringContaining('its action failed')})
    failing.unmount()

    const unmountFramed = mountInFrame(() => <Probe onPress={(source) => pressSources.push(source)} />)
    await Promise.resolve()
    pressSources.length = 0
    await userEvent.click(page.frameLocator(page.getByTitle('Popped-out widget')).getByRole('button', {name: 'Probe'}))
    await userEvent.keyboard('{Enter}')
    expect(pressSources).toEqual(['mouse', 'keyboard'])
    unmountFramed()

    const toolbar = render(() => <ClipboardToolbar />)
    await userEvent.click(page.getByText('Clipboard'))
    await userEvent.tab()
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('Copy')
    await userEvent.tab()
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('Paste')
    await userEvent.keyboard('{Delete}')
    await expect.element(page.getByText('Toolbar removed')).toBeVisible()
    await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument()
    toolbar.unmount()
  })
})

describe('registry listeners', () => {
  test('a listener stopped mid-change hears nothing, one started mid-change hears that change, and separate widgets and a nested registry each hear their own changes', async () => {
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
    const lateHeard: ObservedChange[] = []
    const late: {stop?: () => void} = {}
    const stopStarter = shared.listen({
      listener: () => {
        late.stop ??= shared.listen({listener: (change) => lateHeard.push(change)})
      },
    })
    await pick('North America')
    await expect.element(region()).toHaveTextContent('North America')
    expect(lateHeard[0]).toEqual(expect.objectContaining({key: 'open', value: true}))
    stopStarter()
    late.stop?.()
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
  })
})
