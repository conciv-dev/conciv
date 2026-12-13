import {splitProps, type Component, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {mergeProps} from '@zag-js/solid'
import type {PolymorphicProps} from '@ark-ui/solid/factory'

type FocusHandler = JSX.FocusEventHandlerUnion<Element, FocusEvent> | undefined
export type FocusArgument = Parameters<JSX.FocusEventHandler<Element, FocusEvent>>[0]
type FocusProps = {onFocusIn?: FocusHandler; onFocusOut?: FocusHandler}
type ElementName = keyof JSX.IntrinsicElements
export type AdmitFocus = (event: FocusArgument) => boolean

const admitEveryFocus: AdmitFocus = () => true

function forwardFocus(handler: FocusHandler, event: FocusArgument): void {
  if (typeof handler === 'function') {
    handler(event)
    return
  }
  handler?.[0](handler[1], event)
}

function nativeFocus(
  props: FocusProps & JSX.HTMLAttributes<Element>,
  admitFocus: AdmitFocus,
): JSX.HTMLAttributes<Element> {
  const [focus, rest] = splitProps(props, ['onFocusIn', 'onFocusOut'])
  return mergeProps(rest, {
    'on:focusin': (event: FocusArgument) => {
      if (admitFocus(event)) forwardFocus(focus.onFocusIn, event)
    },
    'on:focusout': (event: FocusArgument) => forwardFocus(focus.onFocusOut, event),
  })
}

function withNativeFocus<U>(
  partProps: (userProps?: U) => JSX.HTMLAttributes<Element>,
  admitFocus: AdmitFocus,
): (userProps?: U) => JSX.HTMLAttributes<Element> {
  return (userProps) => nativeFocus(partProps(userProps), admitFocus)
}

type PartProps<E extends ElementName> = PolymorphicProps<E> & {ref?: unknown}

/* @__NO_SIDE_EFFECTS__ */
export function nativeFocusPart<E extends ElementName, P extends PartProps<E>>(
  Part: Component<P>,
  element: E,
  admitFocus: AdmitFocus = admitEveryFocus,
): Component<P> {
  const tag: string = element
  return (props) => (
    <Part
      {...props}
      asChild={(partProps) => {
        const rebound = withNativeFocus(partProps, admitFocus)
        if (props.asChild) return props.asChild(rebound)
        return <Dynamic component={tag} {...rebound()} ref={props.ref} />
      }}
    />
  )
}
