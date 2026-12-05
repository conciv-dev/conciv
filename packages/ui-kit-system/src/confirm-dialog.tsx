import {Show, splitProps, type JSX} from 'solid-js'
import {Button, buttonClass} from './button.js'
import {Dialog} from './dialog.js'

const DESCRIPTION = 'margin-reset text-chat-md leading-chat text-chat-text-2'
const ACTIONS = 'flex items-center justify-end gap-1.5'

type ConfirmDialogCancelProps = {class: string; ref: (element: HTMLElement) => void; children: string}

type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: JSX.Element
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  cancel?: (cancelProps: () => ConfirmDialogCancelProps) => JSX.Element
}

export function ConfirmDialog(props: ConfirmDialogProps): JSX.Element {
  const [local] = splitProps(props, [
    'open',
    'onOpenChange',
    'title',
    'description',
    'confirmLabel',
    'cancelLabel',
    'onConfirm',
    'cancel',
  ])
  let cancel: HTMLElement | undefined
  const cancelProps = (): ConfirmDialogCancelProps => ({
    class: buttonClass({variant: 'outline'}),
    ref: (element) => {
      cancel = element
    },
    children: local.cancelLabel ?? 'Cancel',
  })
  return (
    <Dialog
      open={local.open}
      onOpenChange={local.onOpenChange}
      title={local.title}
      role="alertdialog"
      dismissable
      initialFocus={() => cancel ?? null}
      footer={
        <div class={ACTIONS}>
          <Show
            when={local.cancel}
            fallback={
              <Button ref={cancelProps().ref} variant="outline" onClick={() => local.onOpenChange(false)}>
                {cancelProps().children}
              </Button>
            }
          >
            {(render) => render()(cancelProps)}
          </Show>
          <Button
            variant="danger"
            onClick={() => {
              local.onConfirm()
              local.onOpenChange(false)
            }}
          >
            {local.confirmLabel}
          </Button>
        </div>
      }
    >
      <Dialog.Description class={DESCRIPTION}>{local.description}</Dialog.Description>
    </Dialog>
  )
}
