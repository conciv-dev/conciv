/// <reference lib="dom" />
import {startConcivPrelude} from './prelude.js'

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

export function startConcivWidget(port: number, redact?: boolean): void {
  if (!canMount(port)) return
  startConcivPrelude({
    apiBase: `http://127.0.0.1:${port}`,
    mount: async (loginCode) => {
      const {mountConciv} = await import('@conciv/app')
      mountConciv(document.body, {id: 'conciv', logRedact: redact ?? false, loginCode})
    },
  })
}
