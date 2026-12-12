export const POPUP_SURFACE = 'bg-base color-base border border-base shadow-lg focus-visible:outline-none'

export const DROPDOWN_SURFACE = `z-dropdown ${POPUP_SURFACE}`

export const POPUP_PRESENCE =
  'hidden data-open:flex flex-col data-open:origin-[var(--transform-origin)] data-open:anim-presence-in'

const LIST_SURFACE = `${DROPDOWN_SURFACE} rounded-lg p-1 text-sm optical-inset-2 font-sans`

export const LIST_PANEL = `${LIST_SURFACE} min-w-44`

export const LIST_PANEL_POPUP = `${POPUP_PRESENCE} min-h-0 ${LIST_PANEL}`

export const LIST_OPTIONS = `${POPUP_PRESENCE} gap-0.5 min-w-$reference-width max-h-60 overflow-y-auto ${LIST_SURFACE}`

export const LIST_ROW = 'flex pad-optical-2 svg:icon-line rounded-sm text-sm cursor-pointer select-none outline-none'

export const LIST_ITEM_STATES =
  'data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed'

export const LIST_PANEL_ITEM = `${LIST_ROW} items-center color-muted`

export const LIST_OPTION = `${LIST_ROW} items-center justify-between ${LIST_ITEM_STATES}`

const LIST_NOTE_INSET = 'py-1.5 px-optical-inset'

export const LIST_GROUP_LABEL = `${LIST_NOTE_INSET} text-xs font-sans color-faint uppercase tracking-wide`

export const LIST_PANEL_GROUP_LABEL = `${LIST_GROUP_LABEL} leading-normal`

export const LIST_PANEL_MESSAGE = `${LIST_NOTE_INSET} text-sm color-faint`

export const LIST_PANEL_ITEM_LABEL = 'block w-full truncate text-cap-box text-sm color-base font-medium'

export const LIST_PANEL_ITEM_DESCRIPTION = 'w-full text-xs leading-tight color-faint line-clamp-2 wrap-anywhere'
