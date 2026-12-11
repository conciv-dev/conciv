export const POPUP_SURFACE = 'z-dropdown bg-base color-base border border-base shadow-lg focus-visible:outline-none'

export const POPUP_OPEN_STATE =
  'hidden data-open:flex flex-col data-open:origin-[var(--transform-origin)] data-open:animate-presence-in data-open:animate-duration-150 data-open:animate-ease-out data-open:motion-reduce:animate-none'

const LIST_SURFACE = `${POPUP_SURFACE} rounded-lg p-1 text-sm optical-inset-2 font-sans`

export const LIST_PANEL = `${LIST_SURFACE} min-w-44`

export const MENU_LIST = `${POPUP_OPEN_STATE} min-h-0 ${LIST_PANEL}`

export const OPTION_LIST = `${POPUP_OPEN_STATE} gap-0.5 min-w-$reference-width max-h-60 overflow-y-auto ${LIST_SURFACE}`

const LIST_ROW =
  'flex items-center pad-optical-2 svg:icon-line rounded-sm text-sm cursor-pointer select-none outline-none'

export const LIST_ITEM_STATES =
  'data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed'

export const LIST_PANEL_ITEM = `${LIST_ROW} color-muted`

export const OPTION_ITEM = `${LIST_ROW} justify-between ${LIST_ITEM_STATES}`

export const LIST_PANEL_GROUP_LABEL =
  'py-1.5 px-optical-inset text-xs leading-normal font-sans color-faint uppercase tracking-wide'

export const LIST_PANEL_MESSAGE = 'py-1.5 px-optical-inset text-sm color-faint'

export const LIST_PANEL_ITEM_LABEL = 'block w-full truncate text-cap-box text-sm color-base font-medium'

export const LIST_PANEL_ITEM_DESCRIPTION = 'w-full text-xs leading-tight color-faint line-clamp-2 wrap-anywhere'
