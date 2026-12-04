import {Show, type JSX} from 'solid-js'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {createFormHook} from '@tanstack/solid-form'
import {useMutation, type EngineTrust} from '@conciv/client'
import {Button, PinInput, type PinInputControls} from '@conciv/ui-kit-system'
import {widgetErrors} from '@conciv/errors'
import {log} from 'evlog'
import {fieldContext, formContext, useFieldContext} from '../settings/form-context.js'
import {PanelRail, RAIL_LEFT, RAIL_MICROLABEL, RAIL_TITLE_ROW} from '../shell/panel-rail.js'

const CODE_LENGTH = 6
const NO_CODE: string[] = []
const NO_CONTROLS: PinInputControls = {clear: () => {}}
const NEW_CODE_PRINTED = 'A new code was printed in your terminal.'

const REFUSAL = {
  mismatch: widgetErrors.LOGIN_CODE_MISMATCH,
  expired: widgetErrors.LOGIN_CODE_EXPIRED,
  failed: widgetErrors.LOGIN_FAILED,
}

export const Route = createLazyFileRoute('/panel/login')({component: LoginScreen})

function LoginScreen(): JSX.Element {
  const context = Route.useRouteContext()
  return (
    <>
      <PanelRail>
        <div class={RAIL_LEFT}>
          <span class={RAIL_MICROLABEL}>CONCIV</span>
          <h2 class={`${RAIL_TITLE_ROW} m-0`}>Authorize conciv</h2>
        </div>
      </PanelRail>
      <Show when={context().login}>{(login) => <LoginForm trust={login().trust()} />}</Show>
    </>
  )
}

async function exchangeCode(trust: EngineTrust, code: string): Promise<string | undefined> {
  const result = await trust.requestTrustWithCode(code).catch((error: unknown) => {
    log.error({action: 'login', message: 'the code exchange failed', error})
    return {refused: 'failed' as const}
  })
  return 'token' in result ? undefined : REFUSAL[result.refused]().message
}

function CodeField(props: {onComplete: (controls: PinInputControls) => void}): JSX.Element {
  const field = useFieldContext<string[]>()
  return (
    <PinInput
      label="One-time authorization code"
      length={CODE_LENGTH}
      value={field().state.value}
      invalid={field().state.meta.errors.length > 0}
      autoFocus
      digitLabel={(position, length) => `Digit ${position} of ${length}`}
      onValueChange={(value) => field().setValue(value, {dontValidate: value.every((digit) => digit === '')})}
      onValueComplete={(_code, controls) => props.onComplete(controls)}
    />
  )
}

const {useAppForm} = createFormHook({fieldContext, formContext, fieldComponents: {CodeField}, formComponents: {}})

function LoginForm(props: {trust: EngineTrust}): JSX.Element {
  const firstCode = Route.useLoaderData()
  const sendCode = useMutation(() => ({
    mutationFn: () => props.trust.requestAuthCode({reissue: true}),
    onError: (error: unknown) =>
      log.error({action: 'login', message: 'could not ask the dev server for a new login code', error}),
  }))
  const form = useAppForm(() => ({
    defaultValues: {code: NO_CODE},
    onSubmitMeta: NO_CONTROLS,
    onSubmitInvalid: ({meta}) => meta.clear(),
  }))
  const codeError = form.useStore((state) => state.fieldMeta.code?.errors[0])
  const codeNotSent = (): boolean => (sendCode.isIdle ? firstCode() === 'failed' : sendCode.isError)
  const alert = (): string => {
    const error = codeError()
    if (typeof error === 'string') return error
    return codeNotSent() ? widgetErrors.LOGIN_CODE_NOT_SENT().message : ''
  }
  return (
    <form
      class="flex flex-col gap-3 p-5 font-chat text-chat-text"
      aria-label="Authorize conciv"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <p class="text-sm text-chat-text-2 m-0">
        conciv can read your project, run commands and open your editor. Confirm it's you before continuing.
      </p>
      <p class="text-sm m-0">Enter the 6-digit code printed in the terminal running your dev server.</p>
      <form.AppField name="code" validators={{onSubmitAsync: ({value}) => exchangeCode(props.trust, value.join(''))}}>
        {(field) => <field.CodeField onComplete={(controls) => void form.handleSubmit(controls)} />}
      </form.AppField>
      <p role="alert" class="text-sm text-chat-danger m-0">
        {alert()}
      </p>
      <p role="status" class="text-sm text-chat-text-2 m-0">
        {sendCode.isSuccess ? NEW_CODE_PRINTED : ''}
      </p>
      <Button variant="link" size="bare" class="min-h-11 self-start" type="button" onClick={() => sendCode.mutate()}>
        Send a new code
      </Button>
    </form>
  )
}
