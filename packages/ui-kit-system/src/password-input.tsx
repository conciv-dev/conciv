import {createMemo, createUniqueId, Show, splitProps, type JSX} from 'solid-js'
import {useFieldContext} from '@ark-ui/solid/field'
import {PasswordInput as Ark} from '@ark-ui/solid/password-input'
import Eye from 'lucide-solid/icons/eye'
import EyeOff from 'lucide-solid/icons/eye-off'
import {useMachine} from './agent/use-machine.js'
import {Button} from './button.js'
import * as passwordField from './machines/password-field/password-field.js'
import {ClipboardCopyButton} from './clipboard-copy-button.js'
import {INPUT_FRAME} from './input-frame.js'
import {Tooltip} from './tooltip.js'
import {cn} from './utils/cn.js'

const INPUT =
  'flex-1 w-full min-w-0 bg-transparent border-none pad-optical-1.75 text-inherit font-mono text-sm leading-5 focus-visible:outline-none placeholder:color-faint read-only:cursor-default'
const ACTIONS = 'flex items-center gap-0.5 shrink-0 px-0.5'

type PasswordInputProps = {
  value: string
  onValueChange?: (value: string) => void
  onBlur?: () => void
  copyable?: boolean
  placeholder?: string
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
  'aria-label'?: string
}

export function PasswordInput(props: PasswordInputProps): JSX.Element {
  const [local] = splitProps(props, [
    'value',
    'onValueChange',
    'onBlur',
    'copyable',
    'placeholder',
    'disabled',
    'readOnly',
    'invalid',
    'class',
    'aria-label',
  ])
  const field = useFieldContext()
  const disabled = () => local.disabled ?? field?.().disabled
  const readOnly = () => local.readOnly ?? field?.().readOnly
  const id = createUniqueId()
  const inputId = () => field?.().ids.control ?? `p-input-${id}-input`
  const service = useMachine({
    machine: passwordField,
    props: {
      id,
      get ids() {
        return {input: inputId()}
      },
      get value() {
        return local.value
      },
      onValueChange: (details: {value: string}) => local.onValueChange?.(details.value),
      get disabled() {
        return disabled()
      },
      get readOnly() {
        return readOnly()
      },
      get invalid() {
        return local.invalid ?? field?.().invalid
      },
      autoComplete: 'new-password',
      // oxlint-disable-next-line conciv/banned-vocabulary
      ignorePasswordManagers: true,
    },
    agent: {actions: ['setValue', 'clear', 'setVisible', 'toggleVisible'], secret: true},
  })
  const api = createMemo(() => passwordField.connect(service, service.normalize))
  return (
    <Ark.RootProvider value={api} class={cn('min-w-0', local.class)}>
      <Ark.Control class={INPUT_FRAME}>
        <Ark.Input
          class={INPUT}
          placeholder={local.placeholder}
          aria-label={local['aria-label']}
          onBlur={() => local.onBlur?.()}
        />
        <span class={ACTIONS}>
          <Ark.Context>
            {(current) => (
              <Ark.VisibilityTrigger
                asChild={(visibilityProps) => {
                  const label = () => (current().visible ? 'Hide secret' : 'Show secret')
                  return (
                    <Tooltip.Root>
                      <Tooltip.Trigger
                        {...visibilityProps()}
                        asChild={(triggerProps) => (
                          <Button
                            {...triggerProps()}
                            variant="ghost"
                            size="icon-sm"
                            aria-label={label()}
                            disabled={disabled()}
                          >
                            <Show when={current().visible} fallback={<Eye aria-hidden="true" />}>
                              <EyeOff aria-hidden="true" />
                            </Show>
                          </Button>
                        )}
                      />
                      <Tooltip.Content>{label()}</Tooltip.Content>
                    </Tooltip.Root>
                  )
                }}
              />
            )}
          </Ark.Context>
          <Show when={local.copyable}>
            <ClipboardCopyButton text={local.value} size="icon-sm" disabled={disabled() || local.value === ''} />
          </Show>
        </span>
      </Ark.Control>
    </Ark.RootProvider>
  )
}
