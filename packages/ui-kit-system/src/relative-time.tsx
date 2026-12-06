import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'
import {LocaleProvider} from '@ark-ui/solid/locale'

export function RelativeTime(props: {value: Date; class?: string}): JSX.Element {
  return (
    <span class={props.class}>
      <LocaleProvider locale={navigator.language}>
        <Format.RelativeTime value={props.value} numeric="auto" style="narrow" />
      </LocaleProvider>
    </span>
  )
}
