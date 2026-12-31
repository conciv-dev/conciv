import {sumBy} from 'es-toolkit'
import {page} from 'vitest/browser'
import {describe, expect, test} from 'vitest'
import {screen} from '@solidjs/testing-library'
import {mountShell} from '../utils/mount-shell.js'
import userEvent from '@testing-library/user-event'
import {composerEngine} from '../utils/sample-engines.js'
import {WS_RPC_PAYLOAD_BUDGET_BYTES} from '@conciv/types/rpc-types'

describe('an engine copy over the socket budget', () => {
  test('two files that together overflow one websocket payload both stay in the composer, the engine copy keeps the first and a notice names the one it could not keep', async () => {
    const user = userEvent.setup({delay: null})
    const engine = composerEngine()
    await mountShell({engine})

    const input = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.click(input)
    const clipboard = new DataTransfer()
    clipboard.items.add(new File(['a'.repeat(8 * 1024 * 1024)], 'first.log', {type: 'text/plain'}))
    clipboard.items.add(new File(['b'.repeat(8 * 1024 * 1024)], 'second.log', {type: 'text/plain'}))
    expect(input).toHaveFocus()
    await user.paste(clipboard)

    expect(await screen.findByRole('button', {name: 'first.log exceeds the 1MB text limit'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'second.log exceeds the 1MB text limit'})).toBeVisible()
    await expect.element(page.getByText('The saved draft could not keep second.log', {exact: true})).toBeVisible()

    const [row, ...more] = engine.drafts()
    expect(more).toHaveLength(0)
    expect(row?.attachments.map((attachment) => attachment.name)).toEqual(['first.log'])
    expect(sumBy(row?.attachments ?? [], (attachment) => attachment.data.length)).toBeLessThanOrEqual(
      WS_RPC_PAYLOAD_BUDGET_BYTES,
    )
  })
})
