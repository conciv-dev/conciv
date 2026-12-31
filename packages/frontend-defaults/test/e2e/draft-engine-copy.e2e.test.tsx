import {sumBy} from 'es-toolkit'
import {page} from 'vitest/browser'
import {describe, expect, test} from 'vitest'
import {screen} from '@solidjs/testing-library'
import {mountShell} from '../utils/mount-shell.js'
import userEvent from '@testing-library/user-event'
import {ENGINE_HARNESS} from '../utils/sample-data.js'
import {composerEngine} from '../utils/sample-engines.js'
import {WS_RPC_PAYLOAD_BUDGET_BYTES} from '@conciv/types/rpc-types'

describe('an engine copy over the socket budget', () => {
  test('two images that together overflow one websocket payload stay in the composer, the engine copy keeps the first and a notice names the one it could not keep', async () => {
    const user = userEvent.setup({delay: null})
    const engine = composerEngine({
      harnesses: [{...ENGINE_HARNESS, harness: {...ENGINE_HARNESS.harness, imageInput: 'native'}}],
    })
    await mountShell({engine})

    const input = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.click(input)
    const clipboard = new DataTransfer()
    clipboard.items.add(new File([new Uint8Array(7 * 1024 * 1024)], 'first.png', {type: 'image/png'}))
    clipboard.items.add(new File([new Uint8Array(7 * 1024 * 1024)], 'second.png', {type: 'image/png'}))
    expect(input).toHaveFocus()
    await user.paste(clipboard)

    expect(await screen.findByRole('button', {name: 'Remove first.png'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Remove second.png'})).toBeVisible()
    await expect.element(page.getByText('The saved draft could not keep second.png', {exact: true})).toBeVisible()

    const [row, ...more] = engine.drafts()
    expect(more).toHaveLength(0)
    expect(row?.attachments.map((attachment) => attachment.name)).toEqual(['first.png'])
    expect(sumBy(row?.attachments ?? [], (attachment) => attachment.data.length)).toBeLessThanOrEqual(
      WS_RPC_PAYLOAD_BUDGET_BYTES,
    )
  })
})
