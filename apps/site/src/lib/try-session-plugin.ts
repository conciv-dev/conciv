import {Plugin} from '@conciv/frontend-plugin-api'
import {TrySession} from '@conciv/plugin-try-it'
import {siteErrors} from '@conciv/errors'
import {z} from 'zod'
import {startTrySession} from './try-session.functions'

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TURNSTILE_ACTION = 'turnstile-spin-v1'

type TurnstileRenderOptions = {
  readonly sitekey: string
  readonly action: string
  readonly callback: (token: string) => void
  readonly 'error-callback': (code: string) => boolean
  readonly 'expired-callback': () => void
  readonly 'timeout-callback': () => void
}

type Turnstile = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string | null | undefined
  remove: (widget: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

const TrySessionOptions = z.object({siteKey: z.string().min(1)})

const REFUSAL_ERRORS = {
  refused: siteErrors.TRY_SESSION_REFUSED,
  expired: siteErrors.TRY_SESSION_EXPIRED,
  unavailable: siteErrors.TRY_SESSION_UNAVAILABLE,
}

function loadTurnstile(): Promise<Turnstile> {
  const loaded = window.turnstile
  if (loaded) return Promise.resolve(loaded)
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.async = true
    script.addEventListener('load', () => {
      if (window.turnstile) resolve(window.turnstile)
      else reject(siteErrors.TRY_SESSION_UNAVAILABLE({internal: {reason: 'turnstile script defined no api'}}))
    })
    script.addEventListener('error', () =>
      reject(siteErrors.TRY_SESSION_UNAVAILABLE({internal: {reason: 'turnstile script failed to load'}})),
    )
    document.head.appendChild(script)
  })
}

function runChallenge(turnstile: Turnstile, siteKey: string): Promise<string> {
  const container = document.createElement('div')
  container.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[2147483647]'
  document.body.appendChild(container)
  const widget: {id?: string | null} = {}
  return new Promise<string>((resolve, reject) => {
    widget.id = turnstile.render(container, {
      sitekey: siteKey,
      action: TURNSTILE_ACTION,
      callback: resolve,
      'error-callback': (code) => {
        reject(siteErrors.TRY_CHALLENGE_FAILED({internal: {code}}))
        return true
      },
      'expired-callback': () => reject(siteErrors.TRY_CHALLENGE_EXPIRED()),
      'timeout-callback': () => reject(siteErrors.TRY_CHALLENGE_EXPIRED()),
    })
  }).finally(() => {
    if (widget.id) turnstile.remove(widget.id)
    container.remove()
  })
}

async function askForSession(turnstileToken: string): Promise<{token: string}> {
  const answer = await startTrySession({data: {turnstileToken}}).catch((cause: unknown) => {
    throw siteErrors.TRY_SESSION_UNAVAILABLE(cause instanceof Error ? {cause} : {internal: {cause}})
  })
  if (answer.status === 'refused') throw REFUSAL_ERRORS[answer.refusal]()
  return {token: answer.token}
}

async function start(siteKey: string): Promise<{token: string}> {
  const turnstile = await loadTurnstile()
  const turnstileToken = await runChallenge(turnstile, siteKey)
  return askForSession(turnstileToken)
}

export const trySessionPlugin: Plugin.Definition = Plugin.define({
  setup(ctx) {
    const {siteKey} = TrySessionOptions.parse(ctx.options)
    ctx.provide(TrySession, {start: () => start(siteKey)})
  },
})
