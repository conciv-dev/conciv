import {createSignal} from 'solid-js'
import {Drawer} from '../../src/index.js'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {mountWithAgent} from '../utils/agent.js'

describe('an agent opens a drawer', () => {
  test('the agent reads the drawer, opens it and moves it to its full snap point, and the person closes it with Escape, then opens it again with a pointer and closes it with its Close button, then drags it a little and it settles back, and drags it past its threshold and it closes, and a non-modal drawer that traps focus keeps Tab inside it and still closes with Escape, and a contained drawer opens inside the box that holds it while a page drawer opens in the layer', async () => {
    const details = mountWithAgent(() => (
      <Drawer.Root snapPoints={[0.5, 1]} lazyMount unmountOnExit>
        <Drawer.Trigger>Open log details</Drawer.Trigger>
        <Drawer.Positioner>
          <Drawer.Content>
            <Drawer.Title>Log details</Drawer.Title>
            <Drawer.CloseTrigger />
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Root>
    ))
    const drawer = details.agent.snapshot().find((entry) => entry.component === 'drawer')
    expect(drawer).toEqual(expect.objectContaining({open: false, snapPoint: 0.5}))
    const opened = await details.agent.act(
      {steps: [{ref: drawer?.ref ?? '', action: 'setOpen', args: [true]}]},
      {callId: 'call-drawer'},
    )
    expect(opened.ok).toBe(true)
    await expect.element(page.getByRole('dialog', {name: 'Log details'})).toBeVisible()
    const snapped = await details.agent.act({steps: [{ref: drawer?.ref ?? '', action: 'setSnapPoint', args: [1]}]})
    expect(snapped.ok).toBe(true)
    expect(details.agent.snapshot()).toEqual([
      expect.objectContaining({component: 'drawer', open: true, snapPoint: 1}),
      expect.objectContaining({component: 'button', label: 'Close', actions: ['press']}),
    ])
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', {name: 'Log details'})).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', {name: 'Open log details'})).toHaveAttribute('aria-expanded', 'false')
    expect(details.heard.slice(0, 3).map((change) => `${change.key} ${String(change.value)} ${change.source}`)).toEqual(
      ['open true agent', 'snapPoint 1 agent', 'open false keyboard'],
    )
    expect(details.heard[0]).toEqual(expect.objectContaining({callId: 'call-drawer'}))
    await userEvent.click(page.getByRole('button', {name: 'Open log details'}))
    await expect.element(page.getByRole('dialog', {name: 'Log details'})).toBeVisible()
    await userEvent.click(page.getByRole('button', {name: 'Close'}))
    await expect.element(page.getByRole('dialog', {name: 'Log details'})).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('button', {name: 'Open log details'}))
    const dialog = page.getByRole('dialog', {name: 'Log details'})
    const dragDown = (steps: number) =>
      userEvent.pointer([
        {target: dialog, coords: {x: 24, y: 8}, keys: '[MouseLeft>]'},
        ...Array.from({length: steps}, () => ({target: dialog, coords: {x: 24, y: 24}})),
        {keys: '[/MouseLeft]'},
      ])
    await expect.element(dialog).toBeVisible()
    await dragDown(1)
    await expect.element(dialog).not.toHaveAttribute('data-dragging')
    await expect.element(dialog).toBeVisible()
    await dragDown(8)
    await expect.element(dialog).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', {name: 'Open log details'})).toHaveAttribute('aria-expanded', 'false')
    details.unmount()
    const [open, setOpen] = createSignal(true)
    const trapped = render(() => (
      <>
        <Drawer title="Run output" open={open()} onOpenChange={setOpen} modal={false} trapFocus contained>
          <button type="button">Copy output</button>
        </Drawer>
        <button type="button">Back to runs</button>
      </>
    ))
    await expect.element(page.elementLocator(trapped.container).getByRole('dialog', {name: 'Run output'})).toBeVisible()
    await userEvent.click(page.getByRole('button', {name: 'Copy output'}))
    await expect.element(page.getByRole('button', {name: 'Copy output'})).toHaveFocus()
    await userEvent.tab()
    await expect.element(page.getByRole('button', {name: 'Close'})).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', {name: 'Run output'})).not.toBeInTheDocument()
    trapped.unmount()
    const placed = render(() => (
      <Drawer title="Run log" open>
        <p>Every line this run wrote.</p>
      </Drawer>
    ))
    await expect.element(page.getByRole('dialog', {name: 'Run log'})).toBeVisible()
    await expect
      .element(page.elementLocator(placed.container).getByRole('dialog', {name: 'Run log'}))
      .not.toBeInTheDocument()
    placed.unmount()
  })
})
