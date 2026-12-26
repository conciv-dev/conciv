import {defineErrorCatalog} from 'evlog'

export const engineRuntimeErrors = /* @__PURE__ */ defineErrorCatalog('engine-runtime', {
  MCP_REQUEST_FAILED: {
    status: 500,
    message: 'The engine could not process the MCP request',
    why: 'The request body could not be read or the MCP server rejected the request',
    fix: 'Check the request format and the MCP server diagnostics',
  },
  WIDGET_FILE_FAILED: {
    status: 500,
    message: 'The engine could not read the widget asset',
    why: 'The widget bundle or chunk was inaccessible',
    fix: 'Check the widget directory and file permissions',
  },
  TOOL_SERVER_REQUEST_FAILED: {
    status: 500,
    message: 'The tool bridge could not process the request',
    why: 'The request body was interrupted or the sandbox RPC handler failed',
    fix: 'Check the harness connection and tool server diagnostics',
  },
  INSTRUCTION_STATE_FAILED: {
    status: 500,
    message: 'The engine could not read or advance the instruction state',
    why: 'The session instruction transaction failed',
    fix: 'Check the project database and available disk space',
  },
  ENDPOINT_UNAVAILABLE: {
    status: 500,
    message: 'The engine could not check or remove the local endpoint record',
    why: 'The saved endpoint could not be opened, decoded or removed safely',
    fix: 'Check the endpoint file and the permissions on its directory',
  },
  SIMULATION_START_FAILED: {
    status: 500,
    message: 'The engine could not start the simulation',
    why: 'The simulation provider failed to load or initialize',
    fix: 'Check the configured simulation and its dependencies',
  },
  WORKER_START_FAILED: {
    status: 500,
    message: 'the engine could not start the QuickJS worker pool',
    why: 'Piscina could not initialize its worker threads',
    fix: 'Check the worker entry point and available memory',
  },
  WORKER_TASK_FAILED: {
    status: 500,
    message: 'the engine could not run the QuickJS task',
    why: 'The worker channel or Piscina task failed',
    fix: 'Check the worker logs and available resources',
  },
  WORKER_HOST_FAILED: {
    status: 500,
    message: 'the engine could not contact the QuickJS host',
    why: 'The worker could not report its lifecycle to its host',
    fix: 'Check whether the engine stopped while the worker was running',
  },
  ISOLATE_OPEN_FAILED: {
    status: 500,
    message: 'the engine could not create a QuickJS context',
    why: 'The isolate rejected the requested bindings or resource limits',
    fix: 'Check the isolate configuration and available memory',
  },
  ISOLATE_EXECUTION_FAILED: {
    status: 500,
    message: 'the engine could not execute the QuickJS program',
    why: 'The isolate rejected execution of the supplied program',
    fix: 'Review the program and its execution limits',
  },
  ISOLATE_CLOSE_FAILED: {
    status: 500,
    message: 'the engine could not release a QuickJS context',
    why: 'The isolate failed to dispose its runtime',
    fix: 'Restart the worker and inspect its memory usage',
  },
  WORKER_POOL_CLOSE_FAILED: {
    status: 500,
    message: 'the QuickJS worker pool could not shut down',
    why: 'Piscina rejected the request to destroy the pool',
    fix: 'Inspect the worker errors and restart the engine to release remaining threads',
  },
  WORKER_TERMINATION_FAILED: {
    status: 500,
    message: 'a remaining QuickJS worker could not be terminated',
    why: 'Node rejected forced termination after pool shutdown',
    fix: 'Check the worker exit logs and restart the engine',
  },
  ADAPTER_STREAM_FAILED: {
    status: 500,
    message: 'the engine could not read the harness stream',
    why: 'The harness rejected a request for the next output event',
    fix: 'Check the harness process and its stderr for a failed turn',
  },
  ADAPTER_CLOSE_FAILED: {
    status: 500,
    message: 'the engine could not close the harness stream',
    why: 'The harness rejected the iterator return request',
    fix: 'Check the harness process for outstanding work',
  },
  TURN_DRAIN_FAILED: {
    status: 500,
    message: 'the engine could not drain the turn response',
    why: 'The streaming response failed before the run could finish',
    fix: 'Check the run and harness logs for the last event',
  },
  SEARCH_INDEX_FAILED: {
    status: 500,
    message: ({step}: {step: string}) => `the engine could not ${step}`,
    why: 'The session search worker could not process the index request',
    fix: 'Check the worker logs and restart the engine to rebuild the session index',
  },
  SEARCH_WORKER_STOP_FAILED: {
    status: 500,
    message: 'the session search worker could not stop',
    why: 'Node rejected the worker termination request',
    fix: 'Check the search worker logs and restart the engine',
  },
  PROGRAM_FAILED: {
    status: 500,
    message: ({detail}: {detail: string}) => detail,
    why: 'the Code Mode program returned a failed execution result',
    fix: 'review the program output and correct the failing operation before running it again',
  },
  SESSION_ID_INVALID: {
    message: ({declared}: {declared: string}) =>
      `the configured conciv session id "${declared}" is not a conciv session id (ses_...)`,
    fix: 'Set the session id to a conciv session id that starts with ses_, or leave it out.',
  },
  HARNESS_SESSION_ID_INVALID: {
    message: ({declared}: {declared: string}) =>
      `the configured harness session id "${declared}" is not a harness session id (up to 128 characters of A-Z, a-z, 0-9, "_" and "-")`,
    fix: 'Set the harness session id to the id the agent CLI gave the session, or leave it out.',
  },
  SETTINGS_NAMESPACE_REFUSED: {
    status: 400,
    message: ({namespace, reason}: {namespace: string; reason: string}) =>
      `conciv: the settings namespace "${namespace}" is refused: ${reason}`,
  },
  SETTINGS_FILE_UNREADABLE: {
    message: ({key}: {key: string}) => `conciv: the settings file "${key}" could not be read`,
    fix: 'Repair or delete the settings file; conciv reads it again on the next change.',
  },
  NATIVE_ROW_CLAIMED: {
    status: 409,
    message: 'another session already holds this harness session',
    why: 'two sessions tried to claim the same native session concurrently',
    fix: 'use the session that already holds the native session',
  },
  NATIVE_ROW_VANISHED: {
    why: 'the session could not be found after its native claim was settled',
    fix: 'refresh the session list and reopen the native session',
    message: ({nativeId}: {nativeId: string}) =>
      `session row for native session "${nativeId}" vanished while claiming it`,
  },
  LISTED_ROW_VANISHED: {
    message: ({sessionId}: {sessionId: string}) => `session row "${sessionId}" vanished while listing native sessions`,
  },
  HARNESS_UNKNOWN: {
    message: ({id, known}: {id: string; known: string}) =>
      `conciv: unknown harness "${id}". Known harnesses: ${known}.`,
    fix: 'Use one of the known harness ids.',
  },
  ACCESS_TOKEN_INVALID: {
    message: 'conciv: accessToken must be a UUID pairing token',
    fix: 'Pass the pairing token the engine printed, or leave the access token out.',
  },
  CAPABILITY_NAME_TAKEN: {
    message: ({name, existing, source}: {name: string; existing: string; source: string}) =>
      `capability name "${name}" is declared by both ${existing} and ${source}`,
    fix: 'Rename the capability in one of the two plugins.',
  },
  ENGINE_STOPPED: {
    message: 'conciv: the engine stopped',
  },
  HARNESS_SESSION_NOT_ENSURED: {
    message: ({harnessSessionId}: {harnessSessionId: string}) =>
      `conciv: the configured harness session "${harnessSessionId}" could not be ensured`,
  },
  SESSION_NOT_ENSURED: {
    message: ({sessionId}: {sessionId: string}) =>
      `conciv: the configured conciv session "${sessionId}" could not be ensured`,
  },
  HOME_UNREACHABLE: {
    message: ({home}: {home: string}) => `conciv: the home ${home} could not be opened`,
  },
  MIGRATION_LOCK_HELD: {
    status: 503,
    message: ({lockFile}: {lockFile: string}) => `conciv: the migration lock ${lockFile} could not be taken`,
    why: 'Another engine is migrating the same conciv state folder.',
    fix: 'Wait for the other engine to finish starting, then start this one again.',
  },
  SUBSCRIBER_OVERFLOW: {
    status: 503,
    message: ({capacity}: {capacity: number}) => `the event subscriber fell ${capacity} events behind`,
    why: 'The subscriber did not read its events as fast as they arrived, so the engine ended its stream.',
    fix: 'Subscribe again.',
  },
  EVENT_ENCODING_FAILED: {
    status: 500,
    message: ({eventType}: {eventType: string}) => `the engine could not encode the ${eventType} event`,
    why: 'The event does not match its public definition.',
    fix: "Read the engine's logs for the event, and report it.",
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    'engine-runtime': typeof engineRuntimeErrors
  }
}
