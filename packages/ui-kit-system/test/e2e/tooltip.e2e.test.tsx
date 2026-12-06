import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {createSignal, Show} from 'solid-js'
import {Tooltip, TooltipIconButton} from '../../src/ui-kit-system.js'

describe('a tooltip group whose buttons leave while one shows its tooltip', () => {
  test('the person tabs to the second button, its tooltip shows, Delete removes the toolbar, and the page goes on without the tooltip', async () => {
    const [shown, setShown] = createSignal(true)
    render(() => (
      <Tooltip.Group>
        <div
          onKeyDown={(event) => {
            if (event.key === 'Delete') setShown(false)
          }}
        >
          <Show when={shown()} fallback={<p>Toolbar removed</p>}>
            <TooltipIconButton tooltip="Copy">C</TooltipIconButton>
            <TooltipIconButton tooltip="Paste">P</TooltipIconButton>
          </Show>
        </div>
      </Tooltip.Group>
    ))
    await userEvent.tab()
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('Copy')
    await userEvent.tab()
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('Paste')
    await userEvent.keyboard('{Delete}')
    await expect.element(page.getByText('Toolbar removed')).toBeVisible()
    await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument()
  })
})
