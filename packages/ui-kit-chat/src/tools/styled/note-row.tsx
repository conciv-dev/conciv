import type {JSX} from 'solid-js'

const NOTE_ROW = 'text-xs leading-normal flex gap-1.5 items-center color-primary'

export function NoteRow(props: {icon: JSX.Element; children: JSX.Element}): JSX.Element {
  return (
    <p class={NOTE_ROW}>
      {props.icon}
      <span>{props.children}</span>
    </p>
  )
}
