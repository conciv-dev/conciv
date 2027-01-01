import {Link} from '../lib/link.js'
import {widgetErrors} from '@conciv/errors'
import type {Login} from './login-provider.js'
import {useMutation} from '@conciv/client/solid'
import {useWidgetAddress} from '../lib/navigate.js'
import {type JSX, onCleanup, onMount} from 'solid-js'
import type {LinkOptions} from '@tanstack/solid-router'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {Button, buttonClass, ButtonLabel, Dialog, PinInput, type PinInputControls} from '@conciv/ui-kit-system'

const CODE_LENGTH = 6

const MESSAGES = {
  authorizing: {text: 'Authorizing…', alert: false},
  newCode: {text: 'A new code was printed in your terminal.', alert: false},
  mismatch: {text: widgetErrors.LOGIN_CODE_MISMATCH().message, alert: true},
  expired: {text: widgetErrors.LOGIN_CODE_EXPIRED().message, alert: true},
  failed: {text: widgetErrors.LOGIN_FAILED().message, alert: true},
  requestFailed: {text: widgetErrors.LOGIN_CODE_NOT_SENT().message, alert: true},
  linkRefused: {
    text: 'That sign-in link was already used or has expired. Enter the code your terminal prints.',
    alert: true,
  },
}

export function LoginDialog(props: {login: Login; close: LinkOptions}): JSX.Element {
  const {navigate} = useWidgetAddress('login')
  onCleanup(useLayers().register(() => true, false))
  const ask = useMutation(() => props.login.requestCode)
  const exchange = useMutation(() => props.login.exchange)
  onMount(() => ask.mutate({reissue: false}))
  let pin: PinInputControls | null = null
  const message = (): {text: string; alert: boolean} | undefined => {
    if (exchange.isPending) return MESSAGES.authorizing
    if (exchange.isError) return MESSAGES.failed
    if (exchange.data?.type === 'refused') return MESSAGES[exchange.data.reason]
    if (ask.isError) return MESSAGES.requestFailed
    if (ask.isSuccess && ask.variables.reissue) return MESSAGES.newCode
    if (ask.variables?.reissue === false && props.login.linkRefused()) return MESSAGES.linkRefused
    return undefined
  }
  return (
    <div class="font-sans color-base">
      <Dialog
        title="Authorize conciv"
        open
        onOpenChange={(open) => {
          if (!open) navigate(props.close)
        }}
        dismissable
        footer={
          <div class="flex items-center justify-between gap-3">
            <Button
              variant="link"
              size="bare"
              class="min-h-11"
              disabled={exchange.isPending}
              onClick={() => {
                exchange.reset()
                ask.mutate({reissue: true}, {onSuccess: () => pin?.focus()})
              }}
            >
              Send a new code
            </Button>
            <Link {...props.close} class={buttonClass({variant: 'outline'})}>
              <ButtonLabel>Close</ButtonLabel>
            </Link>
          </div>
        }
      >
        <div class="flex flex-col gap-3">
          <p class="text-base color-muted">
            conciv can read your project, run commands and open your editor. Confirm it's you before continuing.
          </p>
          <p class="text-base color-base">Enter the 6-digit code printed in the terminal running your dev server.</p>
          <PinInput
            label="One-time authorization code"
            length={CODE_LENGTH}
            invalid={message() === MESSAGES.mismatch}
            disabled={exchange.isPending}
            onReady={(controls) => {
              pin = controls
            }}
            digitLabel={(position, length) => `Digit ${position} of ${length}`}
            onValueChange={(value) => {
              if (message() === undefined || value.every((digit) => digit === '')) return
              exchange.reset()
              ask.reset()
            }}
            onValueComplete={(code, controls) => {
              ask.reset()
              exchange.mutate(code, {
                onSettled: (result) => {
                  if (result?.type !== 'trusted') controls.clear()
                },
              })
            }}
          />
          <div class="grid min-h-2lh text-base">
            <p role="alert" class="col-start-1 row-start-1 color-error">
              {message()?.alert ? message()?.text : ''}
            </p>
            <p role="status" class="col-start-1 row-start-1 color-muted">
              {message()?.alert === false ? message()?.text : ''}
            </p>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
