type ZagEvent = {readonly [key: string]: unknown}

type Reason =
  | 'trigger-press'
  | 'trigger-hover'
  | 'trigger-focus'
  | 'item-press'
  | 'close-press'
  | 'press'
  | 'list-navigation'
  | 'outside-press'
  | 'escape-key'
  | 'focus-out'
  | 'submenu-switch'
  | 'clear-press'
  | 'input-change'
  | 'input-commit'
  | 'remove-press'
  | 'step-key'
  | 'track-press'
  | 'drag'
  | 'increment-press'
  | 'decrement-press'
  | 'scrub'
  | 'paste'
  | 'eye-dropper-pick'
  | 'reset'
  | 'toggle-press'
  | 'form-submit'
  | 'imperative'

type Read = Reason | ((input: {event: ZagEvent; domEvent: Event | undefined}) => Reason)

function dismissal({domEvent}: {domEvent: Event | undefined}): Reason {
  if (!domEvent) {
    return 'focus-out'
  }
  if (domEvent.type.startsWith('key')) {
    return 'escape-key'
  }
  return /^(pointer|mouse|touch|click)/.test(domEvent.type) ? 'outside-press' : 'focus-out'
}

const closing = ({event, domEvent}: {event: ZagEvent; domEvent: Event | undefined}): Reason =>
  event.src === 'interact-outside' ? dismissal({domEvent}) : 'close-press'

const trusted =
  (reason: Reason) =>
  ({event}: {event: ZagEvent}): Reason =>
    event.isTrusted === true ? reason : 'imperative'

const radioPress = ({event, domEvent}: {event: ZagEvent; domEvent: Event | undefined}): Reason =>
  event.isTrusted !== true ? 'imperative' : domEvent?.type.startsWith('key') ? 'list-navigation' : 'item-press'

const stepPress = ({event}: {event: ZagEvent}): Reason =>
  event.hint === 'decrement' ? 'decrement-press' : 'increment-press'

const tabArrow = ({event}: {event: ZagEvent}): Reason =>
  event.src === 'selectNext' || event.src === 'selectPrev' ? 'imperative' : 'list-navigation'

const typed: Readonly<Record<string, Read>> = {TYPED: 'input-change', RESET: 'reset'}

const popup: Readonly<Record<string, Read>> = {
  TOGGLE: 'trigger-press',
  'TRIGGER_VALUE.SET': 'trigger-press',
  TRIGGER_BLUR: 'focus-out',
  CLOSE: closing,
}

const radioGroup: Readonly<Record<string, Read>> = {SET_VALUE: radioPress}

const reasons: Readonly<Partial<Record<string, Readonly<Record<string, Read>>>>> = {
  checkbox: {'CHECKED.SET': trusted('press')},
  switch: {'CHECKED.SET': trusted('press')},
  collapsible: {open: 'trigger-press', close: 'trigger-press'},
  dialog: popup,
  'floating-panel': {ESCAPE: 'escape-key'},
  drawer: {
    OPEN: 'trigger-press',
    'TRIGGER_VALUE.SET': 'trigger-press',
    CLOSE: ({event, domEvent}) =>
      event.src === 'interact-outside' ? dismissal({domEvent}) : 'value' in event ? 'trigger-press' : 'close-press',
    POINTER_UP: 'drag',
  },
  popover: popup,
  'hover-card': {
    POINTER_ENTER: 'trigger-hover',
    POINTER_LEAVE: 'trigger-hover',
    OPEN_DELAY: 'trigger-hover',
    CLOSE_DELAY: 'trigger-hover',
    TRIGGER_FOCUS: 'trigger-focus',
    TRIGGER_BLUR: 'focus-out',
    CLOSE: ({event, domEvent}) => (event.src === 'interact-outside' ? dismissal({domEvent}) : 'imperative'),
  },
  menu: {
    TRIGGER_CLICK: 'trigger-press',
    CONTEXT_MENU: 'trigger-press',
    'LONG_PRESS.OPEN': 'trigger-press',
    ARROW_DOWN: 'trigger-press',
    ARROW_UP: 'trigger-press',
    TRIGGER_POINTERMOVE: 'trigger-hover',
    TRIGGER_POINTERLEAVE: 'trigger-hover',
    'DELAY.OPEN': 'trigger-hover',
    'DELAY.CLOSE': 'trigger-hover',
    ITEM_CLICK: 'item-press',
    ENTER: 'item-press',
    ARROW_LEFT: 'escape-key',
    POINTER_MOVED_AWAY_FROM_SUBMENU: 'submenu-switch',
    TRIGGER_BLUR: 'focus-out',
    CLOSE: closing,
  },
  select: {
    'TRIGGER.CLICK': 'trigger-press',
    'TRIGGER.ENTER': 'trigger-press',
    'TRIGGER.ARROW_DOWN': 'trigger-press',
    'TRIGGER.ARROW_UP': 'trigger-press',
    'TRIGGER.ARROW_LEFT': 'list-navigation',
    'TRIGGER.ARROW_RIGHT': 'list-navigation',
    'TRIGGER.HOME': 'list-navigation',
    'TRIGGER.END': 'list-navigation',
    'TRIGGER.TYPEAHEAD': 'list-navigation',
    'CONTENT.ARROW_DOWN': 'list-navigation',
    'CONTENT.ARROW_UP': 'list-navigation',
    'CONTENT.HOME': 'list-navigation',
    'CONTENT.END': 'list-navigation',
    'CONTENT.TYPEAHEAD': 'list-navigation',
    'ITEM.CLICK': 'item-press',
    'CLEAR.CLICK': 'clear-press',
    'TRIGGER.BLUR': 'focus-out',
    CLOSE: ({event, domEvent}) => (event.src === 'interact-outside' ? dismissal({domEvent}) : 'imperative'),
  },
  combobox: {
    'INPUT.CHANGE': 'input-change',
    'ITEM.CLICK': 'item-press',
    'INPUT.ENTER': 'item-press',
    'TRIGGER.CLICK': 'trigger-press',
    'INPUT.CLICK': 'trigger-press',
    'INPUT.ARROW_DOWN': 'trigger-press',
    'INPUT.ARROW_UP': 'trigger-press',
    'INPUT.ESCAPE': 'escape-key',
    'LAYER.ESCAPE': 'escape-key',
    'LAYER.INTERACT_OUTSIDE': dismissal,
    'INPUT.BLUR': 'focus-out',
    'VALUE.CLEAR': ({event}) => (event.src === 'clear-trigger' ? 'clear-press' : 'imperative'),
  },
  listbox: {
    'ITEM.CLICK': 'item-press',
    'HIGHLIGHT.FIRST': 'list-navigation',
    'HIGHLIGHT.LAST': 'list-navigation',
    'HIGHLIGHT.NEXT': 'list-navigation',
    'HIGHLIGHT.PREV': 'list-navigation',
    NAVIGATE: 'list-navigation',
    'CONTENT.TYPEAHEAD': 'list-navigation',
  },
  tabs: {
    TAB_CLICK: 'item-press',
    TAB_FOCUS: 'list-navigation',
    ARROW_NEXT: tabArrow,
    ARROW_PREV: tabArrow,
    HOME: 'list-navigation',
    END: 'list-navigation',
  },
  'radio-group': radioGroup,
  'segment-group': radioGroup,
  slider: {
    POINTER_DOWN: 'track-press',
    THUMB_POINTER_DOWN: 'drag',
    POINTER_MOVE: 'drag',
    POINTER_UP: 'drag',
    ARROW_INC: 'step-key',
    ARROW_DEC: 'step-key',
    HOME: 'step-key',
    END: 'step-key',
  },
  splitter: {
    POINTER_DOWN: 'drag',
    POINTER_MOVE: 'drag',
    POINTER_UP: 'drag',
    KEYBOARD_MOVE: 'step-key',
  },
  'number-input': {
    'INPUT.CHANGE': 'input-change',
    'INPUT.BLUR': 'input-commit',
    'INPUT.ENTER': 'input-commit',
    'INPUT.ARROW_UP': 'step-key',
    'INPUT.ARROW_DOWN': 'step-key',
    'INPUT.HOME': 'step-key',
    'INPUT.END': 'step-key',
    'TRIGGER.PRESS_DOWN': stepPress,
    'TRIGGER.PRESS_UP': stepPress,
    SPIN: stepPress,
    CHANGE_DELAY: stepPress,
    'SCRUBBER.PRESS_DOWN': 'scrub',
    'SCRUBBER.POINTER_MOVE': 'scrub',
    'SCRUBBER.POINTER_UP': 'scrub',
  },
  'pin-input': {
    'INPUT.CHANGE': 'input-change',
    'INPUT.BACKSPACE': 'input-change',
    'INPUT.DELETE': 'input-change',
    'INPUT.PASTE': 'paste',
  },
  'tags-input': {
    TYPE: 'input-change',
    TAG_INPUT_TYPE: 'input-change',
    TAG_INPUT_ENTER: 'input-change',
    DELIMITER_KEY: 'input-change',
    ENTER: 'input-change',
    BLUR: 'input-change',
    PASTE: 'paste',
    BACKSPACE: 'remove-press',
    DELETE: 'remove-press',
    CLICK_DELETE_TAG: 'remove-press',
  },
  'color-picker': {
    'AREA.POINTER_DOWN': 'track-press',
    'CHANNEL_SLIDER.POINTER_DOWN': 'track-press',
    'AREA.POINTER_MOVE': 'drag',
    'AREA.POINTER_UP': 'drag',
    'CHANNEL_SLIDER.POINTER_MOVE': 'drag',
    'CHANNEL_SLIDER.POINTER_UP': 'drag',
    'AREA.ARROW_UP': 'step-key',
    'AREA.ARROW_DOWN': 'step-key',
    'AREA.ARROW_LEFT': 'step-key',
    'AREA.ARROW_RIGHT': 'step-key',
    'AREA.PAGE_UP': 'step-key',
    'AREA.PAGE_DOWN': 'step-key',
    'CHANNEL_SLIDER.ARROW_UP': 'step-key',
    'CHANNEL_SLIDER.ARROW_DOWN': 'step-key',
    'CHANNEL_SLIDER.ARROW_LEFT': 'step-key',
    'CHANNEL_SLIDER.ARROW_RIGHT': 'step-key',
    'CHANNEL_SLIDER.PAGE_UP': 'step-key',
    'CHANNEL_SLIDER.PAGE_DOWN': 'step-key',
    'CHANNEL_SLIDER.HOME': 'step-key',
    'CHANNEL_SLIDER.END': 'step-key',
    'CHANNEL_INPUT.CHANGE': 'input-commit',
    'CHANNEL_INPUT.BLUR': 'input-commit',
    'SWATCH_TRIGGER.CLICK': 'item-press',
    'EYEDROPPER.CLICK': 'eye-dropper-pick',
    'TRIGGER.CLICK': 'trigger-press',
    INTERACT_OUTSIDE: dismissal,
  },
  editable: {'VALUE.SET': ({event}) => (event.src === 'input.change' ? 'input-change' : 'imperative')},
  input: typed,
  textarea: typed,
  'password-input': {
    ...typed,
    'TRIGGER.CLICK': 'toggle-press',
    HIDE: ({event}) => (event.src === 'form-submit' ? 'form-submit' : 'reset'),
  },
  editor: typed,
}

function readReason({
  name,
  event,
  domEvent,
}: {
  name: string
  event: ZagEvent & {readonly previousEvent?: ZagEvent | undefined}
  domEvent: Event | undefined
}): Reason {
  const table = reasons[name]
  const read = (each: ZagEvent | undefined): Reason | undefined => {
    const type = each?.type
    if (!each || typeof type !== 'string' || each.replaces !== undefined) {
      return undefined
    }
    const found = table?.[type]
    return typeof found === 'function' ? found({event: each, domEvent}) : found
  }
  return read(event) ?? read(event.previousEvent) ?? 'imperative'
}

export {readReason}
