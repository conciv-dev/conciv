import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'
import {LocaleProvider} from '@ark-ui/solid/locale'
import {createReaderLocale} from './reader-locale.js'

export function ByteSize(props: {value: number; class?: string}): JSX.Element {
  const locale = createReaderLocale()
  return (
    <span class={props.class}>
      <LocaleProvider locale={locale()}>
        <Format.Byte value={props.value} unitDisplay="short" />
      </LocaleProvider>
    </span>
  )
}
