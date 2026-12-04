import type {JSX} from 'solid-js'
import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'
import type {ChangeSource} from '../../agent/modality.js'

type ButtonClickEvent = Parameters<JSX.EventHandler<HTMLButtonElement, MouseEvent>>[0]

type ButtonActionDetails = {source: ChangeSource}

type ElementIds = {root?: string | undefined}

interface ButtonProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  disabled?: boolean | undefined
  focusableWhenDisabled?: boolean | undefined
  type?: JSX.ButtonHTMLAttributes<HTMLButtonElement>['type']
  pendingAnnouncement?: string | undefined
  action?: ((event: ButtonClickEvent, details: ButtonActionDetails) => unknown) | undefined
}

type ButtonEvent =
  | {type: 'PRESS'; agentCall?: {readonly callId: string | undefined} | undefined}
  | {type: 'PENDING.START'}
  | {type: 'PENDING.END'}
  | {type: 'ERROR.SET'; error: unknown}
  | {type: 'FORM_DISABLED.SET'; disabled: boolean}

interface ButtonSchema {
  props: ButtonProps
  context: {
    error: unknown
    formDisabled: boolean
    pressSource: ChangeSource | undefined
  }
  computed: {isDisabled: boolean}
  state: 'idle' | 'pending'
  event: ButtonEvent
  action: string
  effect: string
  guard: string
}

type ButtonService = Service<ButtonSchema>

interface ButtonApi<T extends PropTypes = PropTypes> {
  disabled: boolean
  pending: boolean
  error: unknown
  press: () => void
  getRootProps: () => T['button']
  getAnchorProps: () => T['a']
}

export type {ButtonActionDetails, ButtonApi, ButtonClickEvent, ButtonEvent, ButtonProps, ButtonSchema, ButtonService}
