import {plainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'
import {readLogLevel} from '@conciv/types/config-types'
import {mountConciv} from './mount.js'

mountConciv().catch((error: unknown) =>
  plainLog(consoleWrite({level: readLogLevel({}), service: 'conciv-widget'})).error('the widget failed to start', {
    action: 'widget',
    cause: error,
  }),
)
