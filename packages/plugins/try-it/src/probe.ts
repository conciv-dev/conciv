import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {causeFrom, tryItErrors} from './errors/errors.js'

export type TryItProbe = (signal: AbortSignal) => Promise<string>

export type ProbeTarget = {readonly token: string; readonly ports: readonly number[]; readonly probeMs: number}

function authedProbeUrl(base: string, token: string): URL {
  const url = new URL('/rpc/meta/harnesses', base)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url
}

async function probePort(port: number, reach: {readonly token: string; readonly signal: AbortSignal}): Promise<string> {
  const base = `http://127.0.0.1:${port}`
  const response = await fetch(authedProbeUrl(base, reach.token), {method: 'POST', signal: reach.signal}).catch(
    (cause: unknown) => {
      throw tryItErrors.PROBE_FAILED({port, ...causeFrom(cause)})
    },
  )

  if (!response.ok) throw tryItErrors.PROBE_FAILED({port, internal: {status: response.status}})
  return base
}

export function probeCore(target: ProbeTarget): TryItProbe {
  return (signal) => {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(target.probeMs)])
    const reach = {token: target.token, signal: deadline}

    return Promise.any(target.ports.map((port) => probePort(port, reach))).catch((cause: unknown) => {
      throw tryItErrors.PROBE_SILENT(causeFrom(cause))
    })
  }
}
