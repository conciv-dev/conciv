export const EDITABLE_HOVER =
  '[&:hover:not(:focus-visible,:disabled,[readonly],[aria-invalid=true],:has(:is(input,textarea):is(:focus-visible,:disabled,[readonly]),[aria-invalid=true]))]:border-strong'

export const INPUT_FRAME = `flex items-stretch min-w-0 rounded-lg bg-sunken color-base font-sans text-sm leading-5 border border-control trans-composer ${EDITABLE_HOVER} has-[:is(input,textarea):focus-visible]:outline-focus outline-offset-2 has-aria-invalid:border-error has-aria-invalid:ring-3 has-aria-invalid:ring-error-soft has-[:is(input,textarea):disabled]:opacity-50 has-[:is(input,textarea):disabled]:cursor-not-allowed has-[[readonly]]:bg-hover has-[[readonly]]:color-muted`
