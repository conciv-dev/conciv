import {render} from '@solidjs/testing-library'
import type {JSX} from 'solid-js'
import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {EnvironmentProvider, Tooltip} from '../../src/ui-kit-system.js'

describe('the one tooltip waits when cold and not when warm', () => {
  async function preferMotion(value: 'reduce' | 'no-preference'): Promise<void> {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches === (value === 'reduce')) return
    const delivered = new Promise((resolve) => reduced.addEventListener('change', resolve, {once: true}))
    await cdp().send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]})
    await delivered
  }

  function nextFrame(): Promise<number> {
    return new Promise((resolve) => requestAnimationFrame(resolve))
  }

  function Tip(props: {name: string}): JSX.Element {
    return (
      <Tooltip.Root>
        <Tooltip.Trigger>{props.name}</Tooltip.Trigger>
        <Tooltip.Positioner>
          <Tooltip.Content>{`${props.name} the selection`}</Tooltip.Content>
        </Tooltip.Positioner>
      </Tooltip.Root>
    )
  }

  test('the person points at Copy and waits for its tooltip, moves on to Paste and it shows at once, and once the warm window is over Cut waits again', async () => {
    onTestFinished(() => preferMotion('reduce'))
    await preferMotion('no-preference')
    render(() => (
      <EnvironmentProvider>
        <Tip name="Copy" />
        <Tip name="Paste" />
        <Tooltip.Provider warmWindow={1}>
          <Tip name="Cut" />
        </Tooltip.Provider>
      </EnvironmentProvider>
    ))
    const tooltip = page.getByRole('tooltip')
    const button = (name: string) => page.getByRole('button', {name})

    await userEvent.hover(button('Copy'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Copy the selection')

    await userEvent.unhover(button('Copy'))
    await expect.element(tooltip).not.toBeInTheDocument()
    await userEvent.hover(button('Paste'))
    await nextFrame()
    expect(tooltip.element()).toHaveTextContent('Paste the selection')
    await userEvent.unhover(button('Paste'))
    await expect.element(tooltip).not.toBeInTheDocument()

    await userEvent.hover(button('Cut'))
    await expect.element(tooltip).toHaveTextContent('Cut the selection')
    await userEvent.unhover(button('Cut'))
    await expect.element(tooltip).not.toBeInTheDocument()
    await nextFrame()
    await userEvent.hover(button('Cut'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Cut the selection')
  })
})
