const environmentAtLoad =
  typeof window === 'undefined' ? 'server' : String(Reflect.get(window, '__concivDeployEnvironment'))

export function subscribeToEnvironment(): () => void {
  return () => undefined
}

export function readEnvironmentAtLoad(): string {
  return environmentAtLoad
}

export function readServerEnvironment(): string {
  return 'server'
}
