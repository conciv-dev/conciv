import {once} from 'node:events'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {openBrowser} from '../../src/index.js'

describe('open browser', () => {
  it('runs a BROWSER script with node and the url it was given, and none opens nothing', async () => {
    const reported = [Promise.withResolvers<string>(), Promise.withResolvers<string>()]
    let seen = 0
    const recorder = createServer((request, response) => {
      response.end()
      reported[seen]?.resolve(new URL(request.url ?? '/', 'http://recorder').searchParams.get('url') ?? '')
      seen += 1
    })
    recorder.listen(0, '127.0.0.1')
    await once(recorder, 'listening')
    const address = recorder.address()
    const port = typeof address === 'object' && address !== null ? address.port : 0
    const env = {
      OPEN_BROWSER_REPORT_URL: `http://127.0.0.1:${port}/`,
      BROWSER: fileURLToPath(new URL('../fixtures/report-url.mjs', import.meta.url)),
    }
    const withCode = 'http://localhost:3001/shop#tab=cart&conciv_otp=482913'

    await openBrowser(withCode, env)
    await expect(reported[0]?.promise).resolves.toBe(withCode)

    await openBrowser('http://localhost:3001/not-opened', {...env, BROWSER: 'none'})
    await openBrowser('http://localhost:3001/after-none', env)
    await expect(reported[1]?.promise).resolves.toBe('http://localhost:3001/after-none')

    recorder.close()
  })
})
