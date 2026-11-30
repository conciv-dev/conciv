import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const SITES = fileURLToPath(new URL('../fixtures/sites/', import.meta.url))
const WITNESS = fileURLToPath(new URL('../fixtures/witness.html', import.meta.url))
const HOSTNAME = /^[a-z0-9-]+\.test$/

export type SiteServer = {port: number; close(): Promise<void>}

async function readPage(host: string): Promise<string | undefined> {
  if (!HOSTNAME.test(host)) return undefined
  const file = resolve(SITES, host, 'index.html')
  if (!file.startsWith(SITES)) return undefined
  try {
    const [page, witness] = await Promise.all([readFile(file, 'utf8'), readFile(WITNESS, 'utf8')])
    return page.replace('<!--witness-->', witness)
  } catch {
    return undefined
  }
}

export async function startSiteServer(): Promise<SiteServer> {
  const server = createServer((request, response) => {
    const host = (request.headers.host ?? '').split(':')[0] ?? ''
    void readPage(host).then((page) => {
      response.writeHead(page === undefined ? 404 : 200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      })
      response.end(page ?? 'no such site')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address: AddressInfo | string | null = server.address()
  if (address === null || typeof address === 'string') throw new Error('the fixture server has no port')
  return {
    port: address.port,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}
