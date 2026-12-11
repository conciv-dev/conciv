import {expect} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import type {UserEvent} from '@testing-library/user-event'

const CONNECTION = {name: 'Connection'}

type Current = 'page' | false

export async function openConnection(user: UserEvent): Promise<HTMLElement> {
  const open = screen.queryByRole('dialog', CONNECTION)
  if (open) return open
  await user.click(await screen.findByRole('button', CONNECTION))
  return screen.findByRole('dialog', CONNECTION)
}

export async function findSettingsRow(user: UserEvent, current?: Current): Promise<HTMLElement> {
  const card = await openConnection(user)
  return within(card).findByRole('link', current === undefined ? {name: 'Settings'} : {name: 'Settings', current})
}

export async function expectConnectionClosed(): Promise<void> {
  await expect.element(page.getByRole('dialog', {...CONNECTION, exact: true})).not.toBeInTheDocument()
}

export async function pressSettings(user: UserEvent, current?: Current): Promise<void> {
  await user.click(await findSettingsRow(user, current))
  await expectConnectionClosed()
  await expect.element(page.getByRole('button', {...CONNECTION, exact: true})).toHaveFocus()
}
