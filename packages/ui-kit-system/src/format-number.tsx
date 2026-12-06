import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'
import {LocaleProvider} from '@ark-ui/solid/locale'
import {createReaderLocale} from './reader-locale.js'

export function FormatNumber(props: Format.NumberProps): JSX.Element {
  const locale = createReaderLocale()
  return (
    <LocaleProvider locale={locale()}>
      <Format.Number {...props} />
    </LocaleProvider>
  )
}
