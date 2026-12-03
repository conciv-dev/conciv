import cliManifest from '../package.json' with {type: 'json'}

export function serveArgv(agent: string): string[] {
  return ['npx', '-y', `@conciv/cli@${cliManifest.version}`, 'mcp', 'serve', '--agent', agent]
}
