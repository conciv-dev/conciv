import {createHash} from 'node:crypto'

const DIGEST_LENGTH = 16

export function preambleId(plugin: string, source: string): string {
  const digest = createHash('sha256').update(`${plugin}\u0000${source}`).digest('base64url').slice(0, DIGEST_LENGTH)
  return `${encodeURIComponent(plugin)}-${digest}`
}

export function preamblePlugin(id: string): string | null {
  const separator = id.length - DIGEST_LENGTH - 1
  if (id[separator] !== '-') return null
  try {
    return decodeURIComponent(id.slice(0, separator))
  } catch {
    return null
  }
}
