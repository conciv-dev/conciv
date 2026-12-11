import {describe, expect} from 'vitest'
import {page} from 'vitest/browser'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {z} from 'zod'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {openPage} from '../utils/widget-page.js'

describe('the agent inspects conciv itself', () => {
  test('with the switch off the snapshot leaves conciv out, with it on the snapshot lists the composer and the permission card, and an action inside conciv is refused either way', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    const SnapshotSchema = z.object({
      nodes: z.array(z.object({ref: z.string(), role: z.string(), name: z.string().optional()})),
    })
    const COMPOSER = {role: 'textbox', name: 'Message the conciv agent'}
    const READ_ONLY = {message: expect.stringContaining("conciv's own UI")}
    const engine = await openPage(createEngine, {config: {permission: {page_eval: 'ask'}}})
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: `return await external_page_eval(${JSON.stringify({code: "document.querySelector('#price').textContent = 'free'"})})`,
      }),
      TestLLM.text('I left the price alone'),
    )
    render(() => <p id="price">12 euros</p>)
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()

    const off = SnapshotSchema.parse(await engine.session.tool('page_snapshot').call({}))
    expect(off.nodes).not.toContainEqual(expect.objectContaining(COMPOSER))
    expect(
      await engine.session.tool('page_click').failure({selector: '[aria-label="Message the conciv agent"]'}),
    ).toMatchObject(READ_ONLY)

    await user.click(await screen.findByRole('button', {name: 'Connection'}))
    await user.click(
      within(await screen.findByRole('dialog', {name: 'Connection'})).getByRole('link', {name: 'Settings'}),
    )
    await user.click(await screen.findByRole('tab', {name: 'Advanced'}))
    await user.click(await screen.findByRole('switch', {name: 'Let the agent inspect conciv'}))
    expect(await screen.findByRole('button', {name: 'The agent can inspect conciv'})).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Connection'}))
    await user.click(
      within(await screen.findByRole('dialog', {name: 'Connection'})).getByRole('link', {
        name: 'Settings',
        current: 'page',
      }),
    )
    await expect.element(page.getByRole('dialog', {name: 'Connection', exact: true})).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', {name: 'Connection', exact: true})).toHaveFocus()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Change the price')
    await user.click(await screen.findByRole('button', {name: 'Send message'}))
    const ask = await screen.findByRole('group', {name: 'Permission request'})
    const on = SnapshotSchema.parse(await engine.session.tool('page_snapshot').call({}))
    expect(on.nodes).toContainEqual(expect.objectContaining(COMPOSER))
    const deny = on.nodes.find((node) => node.role === 'button' && node.name === 'Deny')
    expect(deny).toMatchObject({ref: expect.any(String)})
    expect(await engine.session.tool('page_click').failure({ref: deny?.ref})).toMatchObject(READ_ONLY)
    expect(
      await engine.session.tool('page_click').failure({selector: '[aria-label="Message the conciv agent"]'}),
    ).toMatchObject(READ_ONLY)

    expect(within(ask).getByRole('button', {name: 'Deny'})).toBeVisible()
    await user.click(within(ask).getByRole('button', {name: 'Deny'}))
    expect(await screen.findByText('I left the price alone')).toBeVisible()
    expect(screen.getByText('12 euros')).toBeVisible()
  })
})
