import {expect} from 'vitest'
import {within} from '@solidjs/testing-library'
import type userEvent from '@testing-library/user-event'

type User = ReturnType<typeof userEvent.setup>

const NEW_SESSION = 'Start a new session'
const MORE_ACTIONS = 'More composer actions'

function popOutShadow(popped: Window | null): ShadowRoot | undefined {
  return popped?.document.querySelector('[data-conciv-pip-host]')?.shadowRoot ?? undefined
}

function composerAction(root: ShadowRoot | undefined): HTMLElement | undefined {
  const found =
    root?.querySelector(`[aria-label="${NEW_SESSION}"]`) ?? root?.querySelector(`[aria-label="${MORE_ACTIONS}"]`)

  return found instanceof HTMLElement ? found : undefined
}

export async function startNewSessionInPopOut(user: User): Promise<void> {
  const popped = window.open('', 'conciv-pip')
  await expect.poll(() => composerAction(popOutShadow(popped)) !== undefined).toBe(true)
  const root = popOutShadow(popped)
  const action = composerAction(root)

  if (!root || !action) throw new Error('the pop-out window is not showing the chat')
  await user.click(action)
  if (action.getAttribute('aria-label') === NEW_SESSION) return

  await expect.poll(() => root.querySelector('[role="menu"]') !== null).toBe(true)
  const menu = root.querySelector('[role="menu"]')

  if (!(menu instanceof HTMLElement)) throw new Error('the pop-out window has no composer menu')
  await user.click(within(menu).getByRole('menuitem', {name: NEW_SESSION}))
}
