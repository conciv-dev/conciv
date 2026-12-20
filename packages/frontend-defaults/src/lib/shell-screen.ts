export type ShellScreen = 'closed' | 'login' | 'panel' | 'pip' | 'quick'

export function shellScreen(screen: ShellScreen) {
  return {shell: {screen}}
}
