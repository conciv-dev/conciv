import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'
import {LocaleProvider} from '@ark-ui/solid/locale'
import {createReaderLocale} from './reader-locale.js'
import {cn} from './utils/cn.js'

export function RelativeTime(props: {value: Date; class?: string}): JSX.Element {
  const locale = createReaderLocale()
  return (
    <span class={cn('tabular-nums', props.class)}>
      <LocaleProvider locale={locale()}>
        <Format.RelativeTime value={props.value} numeric="auto" style="narrow" />
      </LocaleProvider>
    </span>
  )
}
