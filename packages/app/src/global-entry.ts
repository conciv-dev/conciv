import {log} from '@internal/log'
import {mountConciv} from './mount.js'

mountConciv().catch((error: unknown) => log.error('the widget failed to start', {action: 'widget', cause: error}))
