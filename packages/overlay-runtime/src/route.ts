const REGEX_SPECIALS = /[.+?^${}()|[\]\\]/g

function escapePart(part: string): string {
  return part.replace(REGEX_SPECIALS, '\\$&')
}

function toPattern(glob: string): RegExp {
  const source = glob
    .split('**')
    .map((section) => section.split('*').map(escapePart).join('[^/]*'))
    .join('.*')
  return new RegExp(`^${source}$`)
}

export function matchesRoutes(globs: readonly string[], pathname: string): boolean {
  return globs.some((glob) => toPattern(glob).test(pathname))
}
