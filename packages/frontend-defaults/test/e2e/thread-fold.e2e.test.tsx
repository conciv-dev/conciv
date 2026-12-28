import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {FakeLLM} from '@internal/test-utils'
import {sendFromElsewhere} from '../utils/engine-client.js'
import {SESSION_ADDRESS} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {mountShell} from '../utils/mount-shell.js'

describe('the reader keeps their place while the thread changes under them', () => {
  test('a reply arriving below the reader leaves them on the message they were reading', async () => {
    const REPLY = 'The thread keeps the reader where they are while rows above them change size. '.repeat(10)
    const LATER = 'A later reply arrives while the reader is reading an older one.'
    const TURNS = 10
    const PAGE_PX = 120
    const PAGES_BACK = 6
    const user = userEvent.setup()
    const engine = paneEngine()
    for (let turn = 1; turn <= TURNS; turn += 1) engine.reply(FakeLLM.text(`Reply ${turn}. ${REPLY}`))
    for (let turn = 1; turn <= TURNS; turn += 1) await sendFromElsewhere(engine, `Question ${turn}`)
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    expect(await screen.findByRole('article', {name: `You: Question ${TURNS}`})).toBeVisible()

    const log = page.getByRole('log').element()
    await user.click(log)
    for (let step = 0; step < PAGES_BACK; step += 1) {
      await user.keyboard('{PageUp}')
      log.scrollBy({top: -PAGE_PX, behavior: 'instant'})
    }

    const reading = log.getAttribute('data-reading')
    expect(reading, 'the thread says which message the reader is on').not.toBeNull()

    engine.reply(FakeLLM.text(LATER))
    await sendFromElsewhere(engine, 'One more question')
    expect(await screen.findByText(LATER)).toBeVisible()

    expect(log.getAttribute('data-reading'), 'the reader stays on the message they were reading').toBe(reading)
  })
})
