import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {resolve, sep} from 'node:path'

const HOSTNAME = /^[a-z0-9-]+\.test$/

export type FixtureServer = {port: number; close(): Promise<void>}

async function readPage(root: string, host: string): Promise<string | undefined> {
  if (!HOSTNAME.test(host)) return undefined
  const base = resolve(root) + sep
  const file = resolve(base, host, 'index.html')
  if (!file.startsWith(base)) return undefined
  try {
    return await readFile(file, 'utf8')
  } catch {
    return undefined
  }
}

export async function startFixtureServer(root: string): Promise<FixtureServer> {
  const server = createServer((request, response) => {
    const host = (request.headers.host ?? '').split(':')[0] ?? ''
    void readPage(root, host).then((page) => {
      response.writeHead(page === undefined ? 404 : 200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=60',
      })
      response.end(page ?? 'no such fixture site')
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

export function withPort(url: string, port: number): string {
  const parsed = new URL(url)
  parsed.port = String(port)
  return parsed.href
}
