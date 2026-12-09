import type {JSX} from 'solid-js'

export type NoteRowTone = 'link' | 'accent'

const NOTE_ROW = 'text-chat-xs leading-normal flex gap-1.5 items-center'

const NOTE_ROW_TONE: Record<NoteRowTone, string> = {
  link: `${NOTE_ROW} text-chat-accent-link`,
  accent: `${NOTE_ROW} text-chat-accent-text`,
}

export function NoteRow(props: {icon: JSX.Element; tone: NoteRowTone; children: JSX.Element}): JSX.Element {
  return (
    <p class={NOTE_ROW_TONE[props.tone]}>
      {props.icon}
      <span>{props.children}</span>
    </p>
  )
}
