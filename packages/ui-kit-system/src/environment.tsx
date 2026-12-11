import {splitProps, type JSX} from 'solid-js'
import {EnvironmentProvider as ArkEnvironmentProvider, type EnvironmentProviderProps} from '@ark-ui/solid/environment'
import {TooltipProvider} from './tooltip-provider.js'

export function EnvironmentProvider(props: EnvironmentProviderProps): JSX.Element {
  const [local, environment] = splitProps(props, ['children'])
  return (
    <ArkEnvironmentProvider {...environment}>
      <TooltipProvider>{local.children}</TooltipProvider>
    </ArkEnvironmentProvider>
  )
}
