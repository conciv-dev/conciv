import {description, name, route, version} from '@bomb.sh/router'
import cliManifest from '../package.json' with {type: 'json'}
import {authRoute} from './auth.js'
import {envelopeFlag} from '@internal/cli-kit/envelope'
import {logLevelFlag, verboseFlag} from '@internal/cli-kit/log-flags'
import {initCommand} from './init.js'
import {logsRoute} from './logs.js'
import {mcpRoute} from './mcp.js'
import {pluginRoute} from './plugin.js'
import {tabFlag} from './tab-flag.js'
import {toolsRoute} from './tools.js'

export const main = route(
  name('conciv'),
  description('The conciv dev-agent CLI.'),
  version(cliManifest.version),
  envelopeFlag,
  tabFlag,
  verboseFlag,
  logLevelFlag,
  toolsRoute,
  initCommand,
  authRoute,
  mcpRoute,
  logsRoute,
  pluginRoute,
)
