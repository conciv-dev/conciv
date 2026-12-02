import type {JSX} from 'solid-js'
import {useDateFormatter} from '@ark-ui/solid/locale'

export type DateTimeProps = {value: Date; milliseconds?: boolean; class?: string}

export function DateTime(props: DateTimeProps): JSX.Element {
  const formatter = useDateFormatter(() => ({
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    fractionalSecondDigits: props.milliseconds === true ? 3 : undefined,
  }))
  return (
    <time class={props.class} datetime={props.value.toISOString()}>
      {formatter().format(props.value)}
    </time>
  )
}
