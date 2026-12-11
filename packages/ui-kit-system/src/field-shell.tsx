import {createUniqueId, Show, splitProps, type JSX} from 'solid-js'
import {Field} from '@ark-ui/solid/field'
import {Fieldset} from '@ark-ui/solid/fieldset'
import CircleAlert from 'lucide-solid/icons/circle-alert'
import {useMachine} from './agent/use-machine.js'
import * as field from './machines/field/field.js'

const ROOT = 'flex min-w-0 margin-reset p-0 border-none font-sans'
const LAYOUT = {
  row: 'flex-row items-baseline justify-between gap-4',
  stack: 'flex-col gap-2',
}
const HEAD = 'flex flex-col gap-0.5 flex-1 min-w-0'
const LABEL = 'inline-flex items-center gap-2 p-0 text-sm leading-snug font-medium color-base data-disabled:color-muted'
const HELP = 'text-xs leading-snug color-muted'
const ERROR = 'flex items-start gap-1.5 text-xs leading-snug color-error'
const ICON = 'icon-line shrink-0'
const BASELINE_CENTRE = String.raw`before:content-['\200b'] before:w-0 before:self-center before:text-sm before:leading-snug`
const CONTROL = {
  row: `flex items-center shrink-0 justify-end ${BASELINE_CENTRE}`,
  stack: 'flex flex-col gap-1 min-w-0',
}

type FieldShellProps = {
  label: string
  description?: JSX.Element
  error?: string
  layout?: 'row' | 'stack'
  disabled?: boolean
  class?: string
  children: JSX.Element
} & ({group?: false; readOnly?: boolean; required?: boolean} | {group: true; readOnly?: never; required?: never})

function FieldRoot(props: {
  class: string
  error: string | undefined
  disabled: boolean | undefined
  readOnly: boolean | undefined
  required: boolean | undefined
  children: JSX.Element
}): JSX.Element {
  const id = createUniqueId()
  const ids = {root: `field:${id}`, errorText: `field:${id}:error-text`}
  useMachine({
    machine: field,
    props: {
      id,
      ids,
      get errors() {
        return props.error ? [ids.errorText] : []
      },
      get invalid() {
        return Boolean(props.error)
      },
      get disabled() {
        return props.disabled
      },
      get readOnly() {
        return props.readOnly
      },
      get required() {
        return props.required
      },
    },
    agent: {shown: (state) => Array.isArray(state.errors) && state.errors.length > 0},
  })
  return (
    <Field.Root
      ids={ids}
      class={props.class}
      invalid={Boolean(props.error)}
      disabled={props.disabled}
      readOnly={props.readOnly}
      required={props.required}
    >
      {props.children}
    </Field.Root>
  )
}

export function FieldShell(props: FieldShellProps): JSX.Element {
  const [local] = splitProps(props, [
    'label',
    'description',
    'error',
    'layout',
    'group',
    'disabled',
    'readOnly',
    'required',
    'class',
    'children',
  ])
  const layout = () => local.layout ?? 'stack'
  const rootClass = () => `${ROOT}  ${LAYOUT[layout()]}  ${local.class ?? ''}`
  const errorBody = (): JSX.Element => (
    <>
      <CircleAlert class={ICON} aria-hidden="true" />
      <span>{local.error}</span>
    </>
  )
  const body = (parts: {label: JSX.Element; helper: JSX.Element; error: JSX.Element}): JSX.Element => (
    <>
      <div class={HEAD}>
        {parts.label}
        {parts.helper}
        <Show when={layout() === 'row'}>{parts.error}</Show>
      </div>
      <div class={CONTROL[layout()]}>{local.children}</div>
      <Show when={layout() === 'stack'}>{parts.error}</Show>
    </>
  )
  return (
    <Show
      when={local.group}
      fallback={
        <FieldRoot
          class={rootClass()}
          error={local.error}
          disabled={local.disabled}
          readOnly={local.readOnly}
          required={local.required}
        >
          {body({
            label: <Field.Label class={LABEL}>{local.label}</Field.Label>,
            helper: (
              <Show when={local.description}>
                <Field.HelperText class={HELP}>{local.description}</Field.HelperText>
              </Show>
            ),
            error: <Field.ErrorText class={ERROR}>{errorBody()}</Field.ErrorText>,
          })}
        </FieldRoot>
      }
    >
      <Fieldset.Root class={rootClass()} invalid={Boolean(local.error)} disabled={local.disabled}>
        {body({
          label: <Fieldset.Legend class={LABEL}>{local.label}</Fieldset.Legend>,
          helper: (
            <Show when={local.description}>
              <Fieldset.HelperText class={HELP}>{local.description}</Fieldset.HelperText>
            </Show>
          ),
          error: <Fieldset.ErrorText class={ERROR}>{errorBody()}</Fieldset.ErrorText>,
        })}
      </Fieldset.Root>
    </Show>
  )
}

export const FieldPrimitive = Field
