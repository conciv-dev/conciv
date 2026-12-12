export const STORY_STACK = 'flex flex-col gap-5 w-120 max-w-full'

export const STORY_NOTE = 'text-xs color-muted'

export const STORY_TEXT_TRIGGER = 'color-base underline cursor-pointer'

export const STORY_LINK_TRIGGER = 'color-primary underline cursor-pointer'

export function centreOn(element: Element): {x: number; y: number} {
  const {left, top, width, height} = element.getBoundingClientRect()
  return {x: left + width / 2, y: top + height / 2}
}

export function isHitAtCentre(element: Element): boolean {
  const {x, y} = centreOn(element)
  return element.contains(element.ownerDocument.elementFromPoint(x, y))
}
