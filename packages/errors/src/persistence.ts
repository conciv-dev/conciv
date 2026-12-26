import {defineErrorCatalog} from 'evlog'

export const persistenceErrors = /* @__PURE__ */ defineErrorCatalog('persistence', {
  NOT_STORED: {
    status: 413,
    message: ({key}: {key: string}) => `${key} could not be stored in this browser`,
    why: 'The browser storage is full or refused the write.',
    fix: 'Free some browser storage for this site and try again.',
  },
  NOT_READ: {
    message: ({key}: {key: string}) => `${key} could not be read from this browser`,
    why: 'The browser refused to read its storage.',
    fix: 'Allow site storage for this page.',
  },
  ASYNC_SCHEMA: {
    message: ({name}: {name: string}) => `The store ${name} has a schema that validates asynchronously`,
    fix: 'Give the store a schema that validates synchronously.',
  },
  NO_READ_BACK: {
    message: ({refused, field}: {refused: string; field: string}) =>
      `${refused}: it does not read back what it writes at ${field}; a converting schema needs an encode`,
    fix: 'Pass an encode that turns the stored value back into what the schema reads.',
  },
  HISTORY_NOT_READ: {
    message: ({widget}: {widget: string}) => `the history of widget ${widget} could not be read from the engine`,
    why: 'The engine did not answer the history read: it is unreachable or does not trust this browser.',
    fix: 'Reconnect the widget to its engine; the history is read again once the engine trusts this browser.',
  },
  HISTORY_NOT_STORED: {
    message: ({widget}: {widget: string}) => `the history of widget ${widget} could not be written to the engine`,
    why: 'The engine did not answer the history write: it is unreachable or does not trust this browser.',
    fix: 'Reconnect the widget to its engine; the latest history is written again on the next navigation.',
  },
  HISTORY_RETENTION_INVALID: {
    message: ({reason}: {reason: string}) => `conciv: historyRetention: ${reason}`,
    fix: 'Set historyRetention to a duration such as 30d or 12h.',
  },
  NOT_WRITABLE: {
    status: 403,
    message: 'the draft store takes no writes while the engine does not trust this browser',
    fix: 'Trust this browser in the engine, then edit the draft again.',
  },
  STORE_DISPOSED: {
    status: 409,
    message: 'the draft store takes no more writes: the widget that opened it has gone away',
    why: 'A draft store belongs to the widget that opened it and keeps nothing once that widget is gone.',
    fix: 'Open the widget again and make the change in the draft there.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    persistence: typeof persistenceErrors
  }
}
