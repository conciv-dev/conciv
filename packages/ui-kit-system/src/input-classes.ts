export const FIELD_SURFACE = 'rounded-lg bg-sunken color-base font-sans text-sm border border-control'

export const INPUT_SURFACE = `${FIELD_SURFACE} transition-[border-color,box-shadow] duration-120 ease-out [&:hover:not(:focus-visible,:disabled,[readonly],[aria-invalid=true],:has(:is(input,textarea):is(:focus-visible,:disabled,[readonly]),[aria-invalid=true]))]:border-strong`

export const INPUT_FRAME = `flex items-stretch min-w-0 ${INPUT_SURFACE} leading-5 has-[:is(input,textarea):focus-visible]:outline-focus outline-offset-2 has-aria-invalid:border-error has-aria-invalid:ring-3 has-aria-invalid:ring-error-soft has-[:is(input,textarea):disabled]:not-data-readonly:opacity-50 has-[:is(input,textarea):disabled]:cursor-not-allowed has-[[readonly]]:bg-hover has-[[readonly]]:color-muted`

export const FRAMED_INPUT =
  'flex-1 w-full min-w-0 bg-transparent border-none pad-optical-1.75 color-inherit font-mono text-xs leading-5 focus-visible:outline-none read-only:cursor-default'

export const FIELD_LABEL = 'text-xs color-muted font-sans'

export const CONTROL_LABEL = 'text-sm font-sans color-muted'
