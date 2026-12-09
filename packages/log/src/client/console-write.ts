import {isLevelEnabled} from 'evlog'
import {log as consoleLog} from 'evlog/client'
import type {LogLevel} from '@conciv/types/config-types'
import type {EvlogWrite} from '../effect-log.js'

export function consoleWrite(level: LogLevel): EvlogWrite {
  return (line, fields) => {
    if (level !== 'off' && isLevelEnabled(line, level)) consoleLog[line]({service: 'conciv-widget', ...fields})
  }
}
