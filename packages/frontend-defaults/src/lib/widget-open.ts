import {useLocation} from '@tanstack/solid-router'

export function useWidgetOpen() {
  return useLocation({select: (location) => location.search.open === true})
}
