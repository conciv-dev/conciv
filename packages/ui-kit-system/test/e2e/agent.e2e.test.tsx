import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {For, type ComponentProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {AgentRegistryProvider, createRegistry, type ObservedChange} from '../../src/agent.js'
import {createListCollection, EnvironmentProvider, Select} from '../../src/ui-kit-system.js'

describe('a kit select reports to the widget registry', () => {
  type ChangeDetails = Parameters<NonNullable<ComponentProps<typeof Select.Root>['onValueChange']>>[1]

  const regions = createListCollection({
    items: [
      {value: 'eu', label: 'Europe'},
      {value: 'na', label: 'North America'},
    ],
  })

  function Region(props: {
    value?: string[]
    defaultValue?: string[]
    onValueChange?: (value: string[], change: ChangeDetails) => void
  }) {
    return (
      <Select.Root
        collection={regions}
        value={props.value}
        defaultValue={props.defaultValue}
        onValueChange={(details, change) => props.onValueChange?.(details.value, change)}
      >
        <Select.Label>Region</Select.Label>
        <Select.Control>
          <Select.Trigger>
            <Select.ValueText placeholder="Choose a region" />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content>
            <For each={regions.items}>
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

  async function pick(label: string) {
    await userEvent.click(page.getByRole('combobox', {name: 'Region'}))
    await userEvent.click(page.getByRole('option', {name: label}))
  }

  test('the person picks, an app cancels, a select outside a provider works, and a parent controls the value', async () => {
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
  })
})
