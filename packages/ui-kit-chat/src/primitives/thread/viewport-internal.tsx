import {type Accessor, createContext, useContext} from 'solid-js'

export type ViewportInternalValue = {
  element: Accessor<HTMLElement | undefined>
}

const ViewportInternalContext = createContext<ViewportInternalValue>()

export const ViewportInternalProvider = ViewportInternalContext.Provider

export function useViewportInternal(): ViewportInternalValue | undefined {
  return useContext(ViewportInternalContext)
}
