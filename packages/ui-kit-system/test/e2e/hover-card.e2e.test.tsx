import {render} from '@solidjs/testing-library'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {HoverCard} from '../../src/ui-kit-system.js'

describe('one card for several triggers', () => {
  test('the person hovers one trigger, moves to the next and the same card shows its content, a tap opens it, Escape closes it', async () => {
    render(() => (
      <HoverCard.Root>
        <HoverCard.Trigger value="a" aria-label="Alpha">
          A
        </HoverCard.Trigger>
        <HoverCard.Trigger value="b" aria-label="Beta">
          B
        </HoverCard.Trigger>
        <HoverCard.Content aria-label="Status" role="group">
          <HoverCard.Context>
            {(card) => <p>{card().triggerValue === 'a' ? 'Alpha card' : 'Beta card'}</p>}
          </HoverCard.Context>
        </HoverCard.Content>
        <HoverCard.Context>
          {(card) => (
            <button
              type="button"
              onClick={() => {
                card().setTriggerValue('b')
                card().setOpen(true)
              }}
            >
              Tap Beta
            </button>
          )}
        </HoverCard.Context>
      </HoverCard.Root>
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
