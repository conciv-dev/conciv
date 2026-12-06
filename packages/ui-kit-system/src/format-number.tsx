import type {JSX} from 'solid-js'
import {Format} from '@ark-ui/solid/format'

export function FormatNumber(props: Format.NumberProps): JSX.Element {
  return <Format.Number {...props} />
}
