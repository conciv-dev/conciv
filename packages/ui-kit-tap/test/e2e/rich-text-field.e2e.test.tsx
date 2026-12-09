import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {AgentRegistryProvider, createAgent, createRegistry} from '@conciv/ui-kit-system/agent'
import {RichTextField} from '../../src/ui-kit-tap.js'

describe('an agent reads a rich text field', () => {
  test('the agent writes in an editable field, and a disabled field reads as disabled with nothing to do', async () => {
    const registry = createRegistry({misnamed: () => undefined})
    const {agent} = createAgent({registry})
    render(() => (
      <AgentRegistryProvider registry={registry}>
        <RichTextField label="Note" value="" onValueChange={() => undefined} />
        <RichTextField label="Locked note" value="" onValueChange={() => undefined} disabled />
      </AgentRegistryProvider>
    ))
    await expect.element(page.getByRole('textbox', {name: 'Locked note'})).toBeVisible()
    expect(agent.snapshot()).toEqual([
      expect.objectContaining({component: 'editor', actions: ['setValue', 'clear', 'submit']}),
      expect.objectContaining({component: 'editor', disabled: true, actions: []}),
    ])
    const locked = await agent.act({steps: [{ref: 'c2', action: 'setValue', args: ['Ship it']}]})
    expect(locked.ok).toBe(false)
    const written = await agent.act({steps: [{ref: 'c1', action: 'setValue', args: ['Ship it']}]})
    expect(written.ok).toBe(true)
    await expect.element(page.getByRole('textbox', {name: 'Note'})).toHaveTextContent('Ship it')
    agent.destroy()
  })
})
