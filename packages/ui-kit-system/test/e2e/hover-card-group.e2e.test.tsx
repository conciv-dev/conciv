import {render} from '@solidjs/testing-library'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {HoverCardGroup, useHoverCardGroup} from '../../src/ui-kit-system.js'

describe('one card for several triggers', () => {
  test('the person hovers one trigger, moves to the next and the same card shows its content, a tap opens it, Escape closes it', async () => {
    function TapBeta() {
      const group = useHoverCardGroup()
      return (
        <button type="button" onClick={() => group.open('b')}>
          Tap Beta
        </button>
      )
    }
    render(() => (
      <HoverCardGroup.Root label="Status">
        <HoverCardGroup.Trigger value="a" aria-label="Alpha">
          A
        </HoverCardGroup.Trigger>
        <HoverCardGroup.Trigger value="b" aria-label="Beta">
          B
        </HoverCardGroup.Trigger>
        <HoverCardGroup.Content>
          {(value) => <p>{value === 'a' ? 'Alpha card' : 'Beta card'}</p>}
        </HoverCardGroup.Content>
        <TapBeta />
      </HoverCardGroup.Root>
    ))
    await userEvent.hover(page.getByRole('button', {name: 'Alpha'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Alpha card')
    await userEvent.hover(page.getByRole('button', {name: 'Beta'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Beta card')
    expect(page.getByRole('group', {name: 'Status'}).elements()).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('button', {name: 'Tap Beta'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Beta card')
  })
})
