import type {JSX} from 'solid-js'
import {Loader} from '@conciv/ui-kit-system'

export function PluginLoader(): JSX.Element {
  return (
    <Loader.Root size="sm" translations={{value: () => 'Loading'}}>
      <Loader.Indicator />
    </Loader.Root>
  )
}
