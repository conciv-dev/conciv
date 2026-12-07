import {defineErrorCatalog} from 'evlog'

export const widgetErrors = /* @__PURE__ */ defineErrorCatalog('widget', {
  LAYERS_OUTSIDE_PROVIDER: {
    message: 'useLayers called outside the layers provider',
    fix: 'Call useLayers from a component rendered inside the layers provider.',
  },
  NO_WINDOW: {
    message: 'The document has no window to build a stylesheet in',
    why: 'The document is detached from any window, so it cannot hold styles.',
  },
  OPAQUE_WRONG_TYPE: {
    message: ({type, received}: {type: string; received: string}) =>
      `Invalid opaque type, expected '${type}', but got '${received}'`,
    fix: 'Pass a value made by the matching create function.',
  },
  OPAQUE_WRONG_VERSION: {
    message: ({received, expected}: {received: string; expected: string}) =>
      `Invalid opaque type instance, got version ${received}, expected ${expected}`,
    fix: "Pass a value made by conciv's own create function, from the same conciv version.",
  },
  OUTSIDE_PROVIDER: {
    message: ({hook, provider}: {hook: string; provider: string}) => `${hook} called outside ${provider}`,
    fix: 'Call it from a component rendered inside that provider.',
  },
  NO_LIVE_CHAT: {
    status: 404,
    message: ({sessionId}: {sessionId: string}) => `no live chat for session ${sessionId}`,
    why: 'The chat for this session was closed before it was read.',
  },
  CONCIV_INSPECTABLE: {
    message: 'The agent can inspect conciv',
    why: 'Settings › Advanced › "Let the agent inspect conciv" is on, so the page tools read conciv\'s own UI and requests.',
    fix: 'Turn it off in Settings › Advanced when you are done.',
  },
  INVALID_ID: {
    message: 'the widget id is not valid',
    why: 'An id is 1 to 64 letters, digits, - or _.',
    fix: 'Pass an id such as "docs-demo", or none.',
  },
  CANNOT_BIND: {
    message: 'this host cannot bind the widget to an engine',
    fix: 'Give the host platform a connect function.',
  },
  ALREADY_BOUND: {
    status: 409,
    message: 'conciv rpc client already bound',
    why: 'The widget is already connected to an engine.',
  },
  DRAFT_NOT_KEPT: {
    message: ({change}: {change: string}) => `neither this browser nor the engine holds the ${change} draft`,
    why: 'The browser storage and the engine both refused the draft.',
    fix: 'Copy the draft text somewhere safe, then reconnect and try again.',
  },
  RUN_FAILED: {
    message: 'The run failed',
  },
  SEND_REFUSED: {
    status: 409,
    message: 'The message was not sent',
  },
  SEND_SKIPPED: {
    message: 'The message was not sent',
    why: 'The send was withdrawn, empty, or waited on another step.',
  },
  NOTHING_PICKED: {
    message: 'the element was not pinned to the composer',
    why: 'No page plugin can pick an element here, or no chat is open to take the note.',
    fix: 'Add the page plugin and open a chat, then pick the element again.',
  },
  NOT_MOUNTED: {
    message: 'the conciv widget is not mounted',
    why: 'The handle was called before mount() or after unmount().',
    fix: 'Call mount() on the handle first, then call it again.',
  },
  QUICK_TERMINAL_OFF: {
    message: 'the quick terminal is turned off',
    why: 'The host mounted the widget with quickTerminal turned off.',
    fix: 'Mount with quickTerminal on, or do not open it.',
  },
  UNMOUNTED: {
    message: 'the conciv widget was unmounted before the call finished',
    why: 'unmount() closed the widget while the call waited for it or ran.',
    fix: 'Mount the widget again, then repeat the call.',
  },
  MOUNT_FAILED: {
    message: 'the conciv widget did not mount',
    fix: "Read the cause for the step that failed; the widget's logs carry it too.",
  },
  NO_ENGINE_TO_REBIND: {
    message: 'this widget is bound to no engine, so it cannot rebind',
    why: 'The widget runs in servers mode: it picks an engine from the servers list, not from a rebind.',
    fix: 'Mount the widget with an apiBase, then rebind it.',
  },
  LOGIN_CODE_MISMATCH: {
    status: 401,
    message: "That code didn't match. Check your terminal and try again.",
  },
  LOGIN_CODE_EXPIRED: {
    status: 401,
    message: 'That code expired. A new code was printed in your terminal.',
  },
  LOGIN_FAILED: {
    message: 'Something went wrong while authorizing. Please try again.',
  },
  LOGIN_CODE_NOT_SENT: {
    message: 'Could not ask the dev server for a code. Please try again.',
  },
  PREVIEW_READ_ONLY: {
    status: 403,
    message: 'the session preview is read-only',
    fix: 'Open the session to write in it.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    widget: typeof widgetErrors
  }
}
