import {runConcivPluginPreludes} from '@conciv/widget-prelude'
import {startConcivWidget} from '../core/widget-start.js'

const REDACT_ON = ['true', 'yes', 'on', '1', 'y']

const port = process.env.NEXT_PUBLIC_CONCIV_PORT

if (port) {
  runConcivPluginPreludes()
  startConcivWidget(Number(port), REDACT_ON.includes(process.env.NEXT_PUBLIC_CONCIV_LOG_REDACT ?? ''))
}
