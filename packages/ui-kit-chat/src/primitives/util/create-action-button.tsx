import {createMemo, Show, splitProps, type Accessor, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {Primitive, type Slottable} from './primitive.js'

export type ActionButtonState = {run: (event: MouseEvent) => void; disabled?: boolean}

type ButtonBase = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> &
  Slottable<JSX.ButtonHTMLAttributes<HTMLButtonElement>>
export type ActionButtonProps<TArgs = Record<never, never>> = ButtonBase & TArgs

type ActionButtonElementProps = Omit<ButtonBase, 'aria-label'> & {label: string; run: (event: MouseEvent) => void}

function ActionButtonElement(props: ActionButtonElementProps): JSX.Element {
  const [local, machine, rest] = splitProps(props, ['label', 'run'], ['id', 'type', 'disabled'])
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return machine.id
      },
      get ids() {
        return machine.id === undefined ? undefined : {root: machine.id}
      },
      get type() {
        return machine.type ?? 'button'
      },
      get disabled() {
        return machine.disabled
      },
      action: (event) => local.run(event),
    },
  })
  const api = createMemo(() => button.connect(service, normalizeProps))
  return <button {...api().getRootProps()} aria-label={local.label} {...rest} />
}

export function createActionButton<TArgs extends Record<string, unknown> = Record<never, never>>(
  name: string,
  useActionState: (args: TArgs) => Accessor<ActionButtonState | null>,
): (props: ActionButtonProps<TArgs>) => JSX.Element {
  return (props) => {
    const state = useActionState(props)
    const [local, rest] = splitProps(props, ['disabled', 'aria-label'])
    return (
      <Show when={state()}>
        {(active) => (
          <Show
            when={rest.as === undefined && rest.render === undefined}
            fallback={
              <Primitive.button
                type="button"
                aria-label={local['aria-label'] ?? name}
                disabled={local.disabled || active().disabled}
                onClick={(event) => active().run(event)}
                {...rest}
              />
            }
          >
            <ActionButtonElement
              {...rest}
              label={local['aria-label'] ?? name}
              disabled={local.disabled || active().disabled}
              run={(event) => active().run(event)}
            />
          </Show>
        )}
      </Show>
    )
  }
}
