function readFlags(argv: string[]): string[] {
  const end = argv.indexOf('--')
  return end === -1 ? argv : argv.slice(0, end)
}

export function hasFlag(argv: string[], name: string): boolean {
  return readFlags(argv).includes(name)
}

export function readFlag(argv: string[], name: string): string | undefined {
  const flags = readFlags(argv)
  const index = flags.findIndex((arg) => arg === name || arg.startsWith(`${name}=`))
  const flag = flags[index]
  return flag === name ? flags[index + 1] : flag?.slice(name.length + 1)
}
