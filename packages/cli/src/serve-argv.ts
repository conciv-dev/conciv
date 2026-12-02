import type {InitHarnessId} from '@conciv/types/harness-types'

export function serveArgv(agent: InitHarnessId): string[] {
  return ['npx', '-y', '@conciv/cli@latest', 'mcp', 'serve', '--agent', agent]
}
