import {EnvironmentProvider as ArkEnvironmentProvider, type EnvironmentProviderProps} from '@ark-ui/solid/environment'
import {splitProps, type JSX} from 'solid-js'
import {TooltipProvider} from './tooltip-provider.js'

export function EnvironmentProvider(props: EnvironmentProviderProps): JSX.Element {
  const [local, environment] = splitProps(props, ['children'])
  return (
    <ArkEnvironmentProvider {...environment}>
      <TooltipProvider lean={6}>{local.children}</TooltipProvider>
    </ArkEnvironmentProvider>
  )
}

export {useEnvironmentContext, type EnvironmentContext} from '@ark-ui/solid/environment'
