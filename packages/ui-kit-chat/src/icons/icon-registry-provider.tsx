import {chatKitErrors} from '@conciv/errors'
import {createIconRegistry, type IconRegistry} from './registry.js'
import {createContext, type JSX, type ParentProps, useContext} from 'solid-js'

const IconRegistryContext = createContext<IconRegistry>()

export function IconRegistryProvider(props: ParentProps): JSX.Element {
  return <IconRegistryContext.Provider value={createIconRegistry()}>{props.children}</IconRegistryContext.Provider>
}

export function useIconRegistry(): IconRegistry {
  const registry = useContext(IconRegistryContext)

  if (!registry) throw chatKitErrors.ICON_REGISTRY_MISSING()

  return registry
}
