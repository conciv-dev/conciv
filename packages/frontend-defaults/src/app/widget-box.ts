import {createMemo, type Accessor} from 'solid-js'
import {
  createElementSize,
  createWindowSize,
  getElementSize,
  getWindowSize,
  type Size,
} from '@solid-primitives/resize-observer'
import {isPhoneBox} from '@internal/frontend-app-api/lib/media-query'

export type WidgetBox = {
  readonly size: Accessor<Size>
  readonly phone: Accessor<boolean>
  readonly read: () => Size
}

export function sameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height
}

export function createWidgetBox(root: ShadowRoot | Document): WidgetBox {
  const host = hostElement(root)
  const measured = createElementSize(() => host)
  const windowSize = createWindowSize()
  const size = createMemo(
    (): Size =>
      measured.width === null
        ? {width: windowSize.width, height: windowSize.height}
        : {
            width: measured.width,
            height: measured.height,
          },
    undefined,
    {equals: sameSize},
  )
  const phone = createMemo(() => isPhoneBox(size()))
  return {size, phone, read: () => readWidgetBox(root)}
}

function readWidgetBox(root: ShadowRoot | Document): Size {
  const host = hostElement(root)
  const measured = host === null ? undefined : getElementSize(host)
  if (measured === undefined || measured.width === null) return getWindowSize()
  return {width: measured.width, height: measured.height}
}

function hostElement(root: ShadowRoot | Document): Element | null {
  return root instanceof ShadowRoot ? root.host : null
}
