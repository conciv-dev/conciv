import {join} from 'node:path'
import type {HarnessConnectFile} from '@conciv/types/harness-types'
import {CONCIV_COMMAND_GUIDE, CONCIV_RANKING_SENTENCE} from '../agent-guide.js'
import {CLAUDE_CONNECT_MARKETPLACE, CLAUDE_CONNECT_PLUGIN} from './names.js'
import harnessInitManifest from '../../../package.json' with {type: 'json'}

export const CLAUDE_CONNECT_ROOT = 'claude-connect'

export const CLAUDE_CONNECT_PLUGIN_VERSION = harnessInitManifest.version

export const CLAUDE_CONNECT_INSTALL_TARGET = `${CLAUDE_CONNECT_PLUGIN}@${CLAUDE_CONNECT_MARKETPLACE}`

export function claudeConnectDir(stateDir: string): string {
  return join(stateDir, CLAUDE_CONNECT_ROOT)
}

function marketplaceManifest(): string {
  return `${JSON.stringify(
    {
      name: CLAUDE_CONNECT_MARKETPLACE,
      owner: {name: 'conciv'},
      plugins: [
        {
          name: CLAUDE_CONNECT_PLUGIN,
          source: `./${CLAUDE_CONNECT_PLUGIN}`,
          description: 'The conciv skill: how Claude Code uses the conciv MCP tools and CLI.',
        },
      ],
    },
    null,
    2,
  )}\n`
}

function pluginManifest(): string {
  return `${JSON.stringify(
    {
      name: CLAUDE_CONNECT_PLUGIN,
      version: CLAUDE_CONNECT_PLUGIN_VERSION,
      description: 'The conciv skill: how Claude Code uses the conciv MCP tools and CLI.',
      author: {name: 'conciv'},
    },
    null,
    2,
  )}\n`
}

const SKILL_DESCRIPTION =
  'Use for anything about the running app in the browser: checking what a change did, logging in, typing and clicking in the app, why a page looks or behaves wrong, which React component rendered an element and its source line, live props and state, stale or cached data, console errors, re-renders, and the Vite module graph.'

function skillFile(): string {
  return [
    '---',
    'name: conciv',
    `description: ${SKILL_DESCRIPTION}`,
    '---',
    '',
    CONCIV_RANKING_SENTENCE,
    '',
    CONCIV_COMMAND_GUIDE,
    '',
  ].join('\n')
}

export function claudeConnectPluginFiles(opts: {stateDir: string}): HarnessConnectFile[] {
  const root = claudeConnectDir(opts.stateDir)
  const plugin = join(root, CLAUDE_CONNECT_PLUGIN)
  return [
    {path: join(root, '.claude-plugin', 'marketplace.json'), contents: marketplaceManifest()},
    {path: join(plugin, '.claude-plugin', 'plugin.json'), contents: pluginManifest()},
    {path: join(plugin, 'skills', 'conciv', 'SKILL.md'), contents: skillFile()},
  ]
}
