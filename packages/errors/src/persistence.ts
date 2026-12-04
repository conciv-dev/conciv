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
  HISTORY_RETENTION_INVALID: {
    message: ({reason}: {reason: string}) => `conciv: historyRetention: ${reason}`,
    fix: 'Set historyRetention to a duration such as 30d or 12h.',
  },
  NOT_WRITABLE: {
    status: 403,
    message: 'the draft store takes no writes while the engine does not trust this browser',
    fix: 'Trust this browser in the engine, then edit the draft again.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    persistence: typeof persistenceErrors
  }
}
