import {mcpRoute} from './mcp.js'
import {authRoute} from './auth.js'
import {logsRoute} from './logs.js'
import {initCommand} from './init.js'
import {toolsRoute} from './tools.js'
import {pluginRoute} from './plugin.js'
import {envelopeFlag} from './envelope.js'
import {sessionFlag, tabFlag} from './tab-flag.js'
import cliManifest from '../package.json' with {type: 'json'}
import {description, name, route, version} from '@bomb.sh/router'
import {logLevelFlag, logRedactFlag, verboseFlag} from './log-flags.js'

export const main = route(
  name('conciv'),
  description('The conciv dev-agent CLI.'),
  version(cliManifest.version),
  envelopeFlag,
  tabFlag,
  sessionFlag,
  verboseFlag,
  logLevelFlag,
  logRedactFlag,
  toolsRoute,
  initCommand,
  authRoute,
  mcpRoute,
  logsRoute,
  pluginRoute,
)
