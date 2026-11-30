import {command, description, name, toggle, version} from '@bomb.sh/router'
import {logLevelFlag, verboseFlag} from '@internal/cli-kit/log-flags'
import {handler} from '@internal/cli-kit/handler'
import initManifest from '../package.json' with {type: 'json'}
import {runInitModel} from './init.js'

export const main = command(
  name('conciv-init'),
  description('Set this project up for conciv: install, wire the bundler, connect your agents.'),
  version(initManifest.version),
  toggle(name('yes'), description('accept every detected default (no prompts)')),
  toggle(name('dryRun'), description('print the plan without touching anything')),
  toggle(name('force'), description('run even with uncommitted git changes')),
  toggle(name('json'), description('print one JSON envelope instead of prompting')),
  verboseFlag,
  logLevelFlag,
  handler(runInitModel),
)
