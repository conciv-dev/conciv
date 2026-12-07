/// <reference lib="dom" />
import {startLogger} from '@conciv/errors'
import {log} from 'evlog'
import {readLogLevel, type LogLevel} from '@conciv/types/config-types'

export function startPageLog(level: LogLevel): void {
  startLogger(level, {
    env: {service: 'conciv-page'},
    _suppressDrainWarning: true,
  })
}

export function logWidgetFailure(error: unknown): void {
  log.error({action: 'widget', message: 'the widget failed to start', error})
}

async function mountWidget(level: LogLevel): Promise<void> {
  const {mountConciv} = await import('@conciv/app')
  await mountConciv([], level)
}

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

const LOGIN_CODE_PARAM = 'conciv_otp'

function takeLoginCode(): void {
  const url = new URL(location.href)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  const code = fragment.get(LOGIN_CODE_PARAM)
  if (code === null) return
  window.__CONCIV_LOGIN_CODE__ = code
  fragment.delete(LOGIN_CODE_PARAM)
  url.hash = fragment.toString()
  history.replaceState(history.state, '', url.href)
}

export function startConcivWidget(port: number, chosen?: LogLevel): void {
  if (!canMount(port)) return
  const level = readLogLevel({config: chosen})
  startPageLog(level)
  window.__CONCIV_API_BASE__ ??= `http://127.0.0.1:${port}`
  takeLoginCode()
  const startWhenReady = (): void => {
    mountWidget(level).catch(logWidgetFailure)
  }
  if (document.readyState !== 'loading') return startWhenReady()
  document.addEventListener('DOMContentLoaded', startWhenReady, {once: true})
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
    __CONCIV_LOGIN_CODE__?: string
  }
}
