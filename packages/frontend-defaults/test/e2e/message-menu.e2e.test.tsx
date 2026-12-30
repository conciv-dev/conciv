import {FakeLLM} from '@internal/test-utils'
import {describe, expect, test} from 'vitest'
import {mountShell} from '../utils/mount-shell.js'
import {paneEngine} from '../utils/sample-engines.js'
import {SESSION_ADDRESS} from '../utils/sample-data.js'
import {sendFromElsewhere} from '../utils/engine-client.js'
import {userEvent as browserInput, page} from 'vitest/browser'

describe('the message menu of a reply the thread has already moved past', () => {
  test('the reader opens it in the embedded widget and the export item takes the click, not the turn under it', async () => {
    const engine = paneEngine()
    engine.reply(FakeLLM.text('Add the missing await on line 12.'))
    await sendFromElsewhere(engine, 'Why does the test hang')
    engine.reply(FakeLLM.text('Nothing else is pending.'))
    await sendFromElsewhere(engine, 'Done, the suite is green')
    await mountShell({engine, host: 'element', initialEntries: [SESSION_ADDRESS]})

    const reply = page.getByRole('article', {name: 'Reply to: Why does the test hang'})
    await expect.element(reply).toBeVisible()
    await browserInput.hover(reply.getByText('Add the missing await on line 12.'))

    await browserInput.click(reply.getByRole('button', {name: 'More message actions'}))
    const exportItem = page.getByRole('menuitem', {name: 'Export as Markdown'})
    await expect.element(exportItem).toBeVisible()
    await expect.element(page.getByText('Done, the suite is green')).toBeVisible()

    await browserInput.click(exportItem)
    await expect.element(exportItem).not.toBeInTheDocument()
  })
})
