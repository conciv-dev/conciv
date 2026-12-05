import {createMemo, createUniqueId, For, Show, splitProps, type JSX} from 'solid-js'
import {RadioGroup as Ark, type RadioGroupRootProps, type RadioGroupValueChangeDetails} from '@ark-ui/solid/radio-group'
import * as radioGroup from '@zag-js/radio-group'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const ROOT = 'flex flex-col gap-1.5 min-w-0'
const ITEM =
  'relative flex items-start gap-2.5 text-chat-md leading-snug pad-optical-3 rounded-chat-surface-md border border-chat-line-2 cursor-pointer select-none trans-chip hover:bg-chat-fill data-checked:border-chat-accent data-checked:bg-chat-accent-08 data-focus-visible:outline-focus data-focus-visible:outline-offset-2 data-invalid:border-chat-danger data-disabled:opacity-50 data-disabled:cursor-not-allowed data-readonly:cursor-default data-readonly:hover:bg-transparent'
const CONTROL =
  'grid place-items-center shrink-0 size-4 rounded-chat-pill border border-chat-line-2 trans-border data-checked:border-chat-accent after:content-empty after:size-2 after:rounded-chat-pill after:bg-chat-accent after:scale-0 after:trans-tf-expo data-checked:after:scale-100 motion-reduce:after:transition-none'
const CONTROL_LINE = 'flex items-center shrink-0 h-1lh'
const BODY = 'flex flex-col gap-0.5 min-w-0'
const TITLE = 'text-chat-md leading-snug font-medium text-chat-text-hi'
const DESCRIPTION = 'text-chat-sm leading-snug text-chat-text-2'

type RootProps = Omit<RadioGroupRootProps, 'onValueChange'> & {
  onValueChange?: (details: RadioGroupValueChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, radioGroup.props)
  const service = useMachine({machine: radioGroup, props: machine, agent: {actions: ['setValue'], closed: true}})
  const api = createMemo(() => radioGroup.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

const RadioGroup = {...Ark, Root, ItemHiddenInput: nativeFocusPart(Ark.ItemHiddenInput, 'input')}

type RadioCardOption = {value: string; title: string; description?: string; disabled?: boolean}

type RadioCardsProps = {
  options: RadioCardOption[]
  value: string | undefined
  onValueChange?: (value: string, change: ChangeDetails) => void
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  name?: string
  class?: string
  'aria-label'?: string
}

export function RadioCards(props: RadioCardsProps): JSX.Element {
  const [local] = splitProps(props, [
    'options',
    'value',
    'onValueChange',
    'disabled',
    'readOnly',
    'invalid',
    'name',
    'class',
    'aria-label',
  ])
  return (
    <RadioGroup.Root
      class={`${ROOT}  ${local.class ?? ''}`}
      value={local.value ?? null}
      onValueChange={(details, change) => {
        if (details.value !== null) local.onValueChange?.(details.value, change)
      }}
      disabled={local.disabled}
      readOnly={local.readOnly}
      invalid={local.invalid}
      name={local.name}
      aria-label={local['aria-label']}
    >
      <For each={local.options}>
        {(option) => {
          const titleId = createUniqueId()
          const descriptionId = createUniqueId()
          return (
            <RadioGroup.Item class={ITEM} value={option.value} disabled={option.disabled}>
              <span class={CONTROL_LINE}>
                <RadioGroup.ItemControl class={CONTROL} />
              </span>
              <span class={BODY}>
                <RadioGroup.ItemText id={titleId} class={TITLE}>
                  {option.title}
                </RadioGroup.ItemText>
                <Show when={option.description}>
                  {(description) => (
                    <span id={descriptionId} class={DESCRIPTION}>
                      {description()}
                    </span>
                  )}
                </Show>
              </span>
              <RadioGroup.ItemHiddenInput
                aria-labelledby={titleId}
                aria-describedby={option.description ? descriptionId : undefined}
              />
            </RadioGroup.Item>
          )
        }}
      </For>
    </RadioGroup.Root>
  )
}

export const RadioGroupPrimitive = RadioGroup
