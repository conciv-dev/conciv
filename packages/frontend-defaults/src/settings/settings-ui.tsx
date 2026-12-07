import {Match, Show, Switch, splitProps, useContext, type JSX} from 'solid-js'
import {Button, FieldPrimitive as Field, Loader} from '@conciv/ui-kit-system'
import Lock from 'lucide-solid/icons/lock'
import {useFieldContext} from './form-context.js'
import {SettingNote} from './setting-note.js'
import {HEADLINE, HINT, LABEL, ROW, TEXT} from '@internal/frontend-app-api/plugin/settings-layout'

export const MICRO =
  'block text-cap-box font-chat-mono text-chat-micro leading-inherit font-normal uppercase tracking-chat-caps text-chat-dim whitespace-nowrap'
const BUTTON =
  'inline-flex shrink-0 items-center pad-optical-1.5 rounded-chat-sm bg-transparent border border-chat-line-2 font-chat text-chat-sm leading-inherit text-chat-text cursor-pointer focus-ring trans-bg hover:bg-chat-fill-strong disabled:opacity-50 disabled:cursor-not-allowed'
export const BUTTON_WARN = `${BUTTON} border-chat-warn/42 !text-chat-warn hover:!bg-chat-warn/10`
export const BUTTON_DANGER_FILL = `${BUTTON} !bg-chat-danger border-chat-danger !text-chat-on-accent`
const BADGE =
  'min-w-0 truncate py-px px-1.25 rounded-chat-chip border border-chat-line-2 font-chat-mono text-chat-micro leading-inherit font-normal uppercase tracking-widest text-chat-text-2'
const STACK = 'flex flex-col gap-2.5 p-3'
export const NOTE_TEXT = 'font-chat-mono text-chat-2xs leading-inherit text-chat-dim'
export const LOCK = `inline-flex items-center gap-1.25 ${NOTE_TEXT}`
const NOTE = `flex-1 min-w-0 truncate ${NOTE_TEXT}`
const ERROR = 'text-chat-sm leading-snug text-chat-danger'

type RowTextProps = {label: JSX.Element; hint?: JSX.Element; lock?: string; note?: string; error?: string}

function RowText(props: RowTextProps): JSX.Element {
  return (
    <span class={TEXT}>
      <span class={HEADLINE}>
        <Field.Label class={LABEL}>{props.label}</Field.Label>
        <Show when={props.note}>
          <span class={NOTE} title={props.note}>
            {props.note}
          </span>
        </Show>
      </span>
      <Show when={props.hint}>
        <Field.HelperText class={HINT}>{props.hint}</Field.HelperText>
      </Show>
      <Show when={props.lock}>
        {(reason) => (
          <span class={LOCK}>
            <Lock class="size-2.75 shrink-0" aria-hidden="true" />
            {reason()}
          </span>
        )}
      </Show>
      <Field.ErrorText class={ERROR}>{props.error}</Field.ErrorText>
    </span>
  )
}

type SettingRowProps = {
  label: string
  hint?: JSX.Element
  lock?: string
  layout?: 'row' | 'stack'
  children: JSX.Element
}

export function useFieldStatus(): {error: () => string | undefined; note: () => string | undefined} {
  const field = useFieldContext<unknown>()
  const readNote = useContext(SettingNote)
  return {
    error: () => {
      const first = field().state.meta.errors.at(0)
      return first === undefined || first === null ? undefined : String(first)
    },
    note: () => readNote(field().name),
  }
}

export function SettingRow(props: SettingRowProps & {error?: string; note?: string}): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock', 'layout', 'children', 'error', 'note'])
  return (
    <Field.Root
      class={local.layout === 'stack' ? STACK : ROW}
      invalid={local.error !== undefined}
      readOnly={Boolean(local.lock)}
    >
      <RowText label={local.label} hint={local.hint} lock={local.lock} note={local.note} error={local.error} />
      {local.children}
    </Field.Root>
  )
}

export function FieldRow(props: SettingRowProps): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock', 'layout', 'children'])
  const status = useFieldStatus()
  return (
    <SettingRow
      label={local.label}
      hint={local.hint}
      lock={local.lock}
      layout={local.layout}
      error={status.error()}
      note={status.note()}
    >
      {local.children}
    </SettingRow>
  )
}

export function Badge(props: {children: JSX.Element}): JSX.Element {
  return <span class={BADGE}>{props.children}</span>
}

const FAILED = 'flex flex-col items-start gap-2 text-chat-md leading-inherit text-chat-text-2'

type SettingsLoadProps = {status: 'pending' | 'error' | 'success'; retry: () => void; children: JSX.Element}

export function SettingsLoad(props: SettingsLoadProps): JSX.Element {
  return (
    <Switch>
      <Match when={props.status === 'success'}>{props.children}</Match>
      <Match when={props.status === 'error'}>
        <div class={FAILED} role="alert">
          <p>Your conciv settings could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => props.retry()}>
            Retry
          </Button>
        </div>
      </Match>
      <Match when={props.status === 'pending'}>
        <Loader.Root class="py-6 text-chat-text-2" translations={{value: () => 'Loading settings'}}>
          <Loader.Indicator />
          <Loader.Text>
            <Loader.Label>Loading settings…</Loader.Label>
          </Loader.Text>
        </Loader.Root>
      </Match>
    </Switch>
  )
}
