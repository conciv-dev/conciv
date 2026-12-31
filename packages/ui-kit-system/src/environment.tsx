import {type JSX, splitProps} from 'solid-js'
import {LayerStackProvider} from './layer-stack.js'
import {TooltipProvider} from './tooltip-provider.js'
import {EnvironmentProvider as ArkEnvironmentProvider, type EnvironmentProviderProps} from '@ark-ui/solid/environment'

export function EnvironmentProvider(props: EnvironmentProviderProps): JSX.Element {
  const [local, environment] = splitProps(props, ['children'])
  return (
    <ArkEnvironmentProvider {...environment}>
      <LayerStackProvider>
        <TooltipProvider lean={6}>{local.children}</TooltipProvider>
      </LayerStackProvider>
    </ArkEnvironmentProvider>
  )
}

export {useEnvironmentContext, type EnvironmentContext} from '@ark-ui/solid/environment'
