import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import {unreadable} from '../../src/measure/reading.js'
import type {PageRef} from '../../src/tools/schemas.js'

describe('a page call that did not answer in time is not reported as a page that closed', () => {
  const page: PageRef = {tab: 'tab_1848322a-cdfd-4f02-a8e8-f19a9fc0d01d', route: '/landing'}

  const TIMED_OUT =
    '[page.timeout] page.design-experimental.measure did not finish within 5 seconds; its outcome is unknown. List the tabs and inspect the page before you repeat a changing action.'

  it('says the page did not answer, keeps the detail, and never claims the page is no longer open', () => {
    const unanswered = unreadable(page, TIMED_OUT)

    expect(unanswered.code).toBe(designErrors.PAGE_UNANSWERED.code)
    expect(unanswered.message).not.toContain('is no longer open')
    expect(unanswered.message).toContain('did not answer in time')
    expect(unanswered.message).toContain('/landing')
    expect(unanswered.message).toContain('[page.timeout]')
  })

  it('still says a page that genuinely went away is no longer open, whatever carried the detail', () => {
    const disconnected = unreadable(
      page,
      '[page.disconnected] The page connection closed; the action may already have run.',
    )
    const rootless = unreadable(page, 'the page sent styles with no root element')

    for (const gone of [disconnected, rootless]) {
      expect(gone.code).toBe(designErrors.PAGE_GONE.code)
      expect(gone.message).toContain('is no longer open')
      expect(gone.message).not.toContain('did not answer in time')
    }
  })
})
