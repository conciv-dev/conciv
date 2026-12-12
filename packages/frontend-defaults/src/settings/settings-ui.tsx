import {Match, Switch, splitProps, useContext, type JSX} from 'solid-js'
import {Button, Loader} from '@conciv/ui-kit-system'
import {SettingRow} from '@internal/frontend-app-api/plugin/settings-layout'
import {MICRO_LABEL} from '../lib/classes.js'
import {useFieldContext} from './form-context.js'
import {SettingNote} from './setting-note.js'

export const MICRO = `cap-text ${MICRO_LABEL} font-normal whitespace-nowrap`
const BUTTON_SHAPE =
  'inline-flex shrink-0 items-center pad-optical-1.5 rounded-sm border font-sans text-xs leading-inherit cursor-pointer focus-ring trans-colors disabled:dim-not-allowed'
export const BUTTON_WARN = `${BUTTON_SHAPE} bg-transparent border-warning-edge color-warning hover:bg-warning-soft`
export const BUTTON_DANGER_FILL = `${BUTTON_SHAPE} bg-error border-error color-inverted hover:bg-error-hover`

type FieldRowProps = {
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

export function FieldRow(props: FieldRowProps): JSX.Element {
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

const FAILED = 'flex flex-col items-start gap-2 text-sm leading-inherit color-muted'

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
        <Loader.Root class="py-6 color-muted" translations={{value: () => 'Loading settings'}}>
          <Loader.Indicator />
          <Loader.Text>
            <Loader.Label>Loading settings…</Loader.Label>
          </Loader.Text>
        </Loader.Root>
      </Match>
    </Switch>
  )
}
