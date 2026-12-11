export const HIDDEN_ATTRIBUTE_HIDES = '[&[hidden]]:hidden'

export const BORDER_SHADOW_TRANSITION =
  '[transition:border-color_120ms_var(--chat-ease),box-shadow_120ms_var(--chat-ease)]'

export const EDITABLE_HOVER_BORDER =
  '[&:hover:not(:focus-visible,:disabled,[readonly],[aria-invalid=true],:has(:is(input,textarea):is(:focus-visible,:disabled,[readonly]),[aria-invalid=true]))]:border-strong'

export const OPEN_POPUP_ANIMATION =
  'data-open:origin-[var(--transform-origin)] data-open:animate-chat-presence-in data-open:animate-duration-150 data-open:animate-ease-out data-open:motion-reduce:animate-none'

export const VIEWPORT_MAX_WIDTH = 'max-w-[calc(100vw-2rem)]'
