import {Button} from '../../src/index.js'
import {describe, expect, test} from 'vitest'
import {mountThroughSlot, mountWithAgent} from '../utils/agent.js'

describe('a confirm region names the steps it covers', () => {
  test('a step the nearest region leaves out runs, one a blanket region covers needs the person, and a region wrapping the slot a step is assigned to needs the person even when the nearest region leaves that step out', async () => {
    const sends = 'Sends this message as you'
    const ships = 'Ships the release to every customer'
    const needsAPerson = (confirm: string) => ({
      step: 0,
      message: `Needs a person: "${confirm}". Ask them to press "Ship the release" themselves.`,
    })
    const presses: string[] = []
    const scoped = mountWithAgent(() => (
      <div data-agent-confirm={sends} data-agent-confirm-on="submit">
        <Button onClick={() => presses.push('scoped')}>Ship the release</Button>
      </div>
    ))
    const pressed = await scoped.agent.act({steps: [{ref: 'Ship the release', action: 'press'}]})
    expect(pressed.ok).toBe(true)
    expect(presses).toEqual(['scoped'])
    expect(scoped.agent.snapshot().some((component) => component.confirm === sends)).toBe(false)
    scoped.unmount()

    const blanket = mountWithAgent(() => (
      <div data-agent-confirm={sends}>
        <Button onClick={() => presses.push('blanket')}>Ship the release</Button>
      </div>
    ))
    const asked = await blanket.agent.act({steps: [{ref: 'Ship the release', action: 'press'}]})
    expect(asked.error).toEqual(needsAPerson(sends))
    expect(blanket.agent.snapshot()).toEqual(expect.arrayContaining([expect.objectContaining({confirm: sends})]))
    blanket.unmount()

    const slotted = mountThroughSlot({
      around: ships,
      ui: () => (
        <div data-agent-confirm={sends} data-agent-confirm-on="submit">
          <Button onClick={() => presses.push('slotted')}>Ship the release</Button>
        </div>
      ),
    })
    const acrossTheSlot = await slotted.agent.act({steps: [{ref: 'Ship the release', action: 'press'}]})
    expect(acrossTheSlot.error).toEqual(needsAPerson(ships))
    expect(slotted.agent.snapshot()).toEqual(expect.arrayContaining([expect.objectContaining({confirm: ships})]))
    expect(presses).toEqual(['scoped'])
    slotted.unmount()
  })
})
