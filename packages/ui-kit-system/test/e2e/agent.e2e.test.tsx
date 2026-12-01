import {describe, expect, test} from 'vitest'
import {render, screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {Index, onCleanup} from 'solid-js'
import {
  AgentProvider,
  createListCollection,
  Select,
  useAgentRegistry,
  type AgentChange,
  type AgentRegistry,
} from '../../src/ui-kit-system.js'

describe('an agent and a person both change a kit select', () => {
  test('the select is in the snapshot with its actions, an agent picks a region by its label, the person picks another, and the change stream names who made each change', async () => {
    const user = userEvent.setup()
    const regions = createListCollection({
      items: [
        {value: 'eu', label: 'Europe'},
        {value: 'na', label: 'North America'},
      ],
    })
    const changes: AgentChange[] = []
    const found: {registry?: AgentRegistry} = {}

    function Listener() {
      const registry = useAgentRegistry()
      found.registry = registry
      if (registry) onCleanup(registry.subscribe((change) => changes.push(change)))
      return null
    }

    render(() => (
      <AgentProvider>
        <Listener />
        <Select.Root collection={regions} defaultValue={['eu']}>
          <Select.Label>Region</Select.Label>
          <Select.Control>
            <Select.Trigger>
              <Select.ValueText />
            </Select.Trigger>
          </Select.Control>
          <Select.Positioner>
            <Select.Content>
              <Index each={regions.items}>
                {(item) => (
                  <Select.Item item={item()}>
                    <Select.ItemText>{item().label}</Select.ItemText>
                  </Select.Item>
                )}
              </Index>
            </Select.Content>
          </Select.Positioner>
        </Select.Root>
      </AgentProvider>
    ))
    const trigger = screen.getByRole('combobox', {name: 'Region'})
    await expect.element(trigger).toHaveTextContent('Europe')

    expect(found.registry?.snapshot()).toEqual([
      expect.objectContaining({
        kind: 'select',
        label: 'Region',
        value: ['eu'],
        open: false,
        actions: ['setOpen', 'setValue', 'clearValue'],
        items: [
          {value: 'eu', label: 'Europe'},
          {value: 'na', label: 'North America'},
        ],
      }),
    ])

    expect(found.registry?.act({steps: [{ref: 'Region', action: 'setValue', args: ['Asia']}]})).toEqual({
      ok: false,
      steps: [],
      error: {step: 0, message: 'No item "Asia" in Region (c1). Its items: Europe, North America.'},
    })
    expect(found.registry?.act({steps: [{ref: 'Region', action: 'press'}]})).toEqual({
      ok: false,
      steps: [],
      error: {step: 0, message: 'select c1 takes no press now. It takes: setOpen, setValue, clearValue.'},
    })
    expect(found.registry?.act({steps: [{ref: 'Region', action: 'setValue', args: ['North America']}]})).toEqual({
      ok: true,
      steps: [{step: 0, ref: 'c1'}],
    })
    await expect.element(trigger).toHaveTextContent('North America')

    await user.click(trigger)
    await user.click(await screen.findByRole('option', {name: 'Europe'}))
    await expect.element(trigger).toHaveTextContent('Europe')

    expect(changes.filter((change) => change.key === 'value')).toEqual([
      {ref: 'c1', kind: 'select', label: 'Region', key: 'value', value: ['na'], source: 'agent'},
      {ref: 'c1', kind: 'select', label: 'Region', key: 'value', value: ['eu'], source: 'pointerup'},
    ])
  })
})
