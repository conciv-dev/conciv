import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {causeFrom, tryItErrors} from './errors/errors.js'

function authedProbeUrl(base: string, token: string): URL {
  const url = new URL('/rpc/meta/harnesses', base)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url
}

async function probePort(port: number, {token, signal}: {token: string; signal: AbortSignal}) {
  const base = `http://127.0.0.1:${port}`
  let response: Response
  try {
    response = await fetch(authedProbeUrl(base, token), {method: 'POST', signal})
  } catch (cause) {
    throw tryItErrors.PROBE_FAILED({port, ...causeFrom(cause)})
  }
  if (!response.ok) throw tryItErrors.PROBE_FAILED({port, internal: {status: response.status}})
  return base
}

export async function probeCore(
  token: string,
  ports: readonly number[],
  probeMs: number,
  sweep?: AbortSignal,
): Promise<string> {
  const race = new AbortController()
  const signals = [race.signal, AbortSignal.timeout(probeMs)]
  if (sweep) signals.push(sweep)
  const signal = AbortSignal.any(signals)
  try {
    return await Promise.any(ports.map((port) => probePort(port, {token, signal})))
  } catch (error) {
    if (error instanceof AggregateError) throw tryItErrors.PROBE_SILENT()
    throw error
  } finally {
    race.abort()
  }
}
