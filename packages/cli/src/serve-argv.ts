export function serveArgv(agent: string): string[] {
  return ['npx', '-y', '@conciv/cli@latest', 'mcp', 'serve', '--agent', agent]
}
