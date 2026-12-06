import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'
import {LocaleProvider} from '@ark-ui/solid/locale'

export function FormatNumber(props: Format.NumberProps): JSX.Element {
  return (
    <LocaleProvider locale={navigator.language}>
      <Format.Number {...props} />
    </LocaleProvider>
  )
}
