import {createMemo, createContext, splitProps, useContext, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {runClick} from '../util/run-click.js'
import {Primitive} from '../util/primitive.js'
import {useComposerContext} from '../composer/composer-context.js'
import type {Attachment as AttachmentState} from './attachment-adapter.js'
import {chatKitErrors} from '@conciv/errors'

const AttachmentContext = createContext<AttachmentState>()

export const AttachmentProvider = AttachmentContext.Provider

export function useAttachment(): AttachmentState {
  const context = useContext(AttachmentContext)
  if (!context)
    throw chatKitErrors.OUTSIDE_PROVIDER({
      part: 'Attachment.*',
      provider: 'a Composer.Attachments / Message.Attachments',
    })
  return context
}

function extension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toUpperCase() : 'FILE'
}

function Root(props: JSX.HTMLAttributes<HTMLDivElement>): JSX.Element {
  const attachment = useAttachment()
  return <Primitive.div data-attachment="" data-status={attachment.status.type} {...props} />
}

function Name(props: JSX.HTMLAttributes<HTMLSpanElement>): JSX.Element {
  const attachment = useAttachment()
  return <Primitive.span {...props}>{props.children ?? attachment.name}</Primitive.span>
}

function Thumb(props: JSX.HTMLAttributes<HTMLDivElement>): JSX.Element {
  const attachment = useAttachment()
  return <Primitive.div {...props}>{props.children ?? extension(attachment.name)}</Primitive.div>
}

function Remove(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const attachment = useAttachment()
  const composer = useComposerContext()
  const [machine, rest] = splitProps(props, ['id', 'type', 'disabled', 'onClick'])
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
      action: (event) =>
        runClick({handler: machine.onClick, event, fallback: () => void composer.removeAttachment(attachment.id)}),
    },
  })
  const api = createMemo(() => button.connect(service, normalizeProps))
  return <button {...api().getRootProps()} aria-label={`Remove ${attachment.name}`} {...rest} />
}

export const Attachment = Object.assign(Root, {Root, Name, Thumb, Remove})
