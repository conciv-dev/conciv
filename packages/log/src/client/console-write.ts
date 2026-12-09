import {isLevelEnabled} from 'evlog'
import {log as consoleLog} from 'evlog/client'
import type {LogLevel} from '@conciv/types/config-types'
import type {EvlogWrite} from '../effect-log.js'

export function consoleWrite({level, service}: {readonly level: LogLevel; readonly service: string}): EvlogWrite {
  return (line, fields) => {
    if (level !== 'off' && isLevelEnabled(line, level)) consoleLog[line]({service, ...fields})
  }
}
