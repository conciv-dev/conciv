const MARKS = /[?#]/u

export function modulePath(id: string): string {
  const mark = MARKS.exec(id)

  return mark?.index === undefined ? id : id.slice(0, mark.index)
}

export function moduleQuery(id: string): string {
  const mark = id.indexOf('?')

  if (mark === -1) return ''

  const rest = id.slice(mark + 1)
  const fragment = rest.indexOf('#')

  return fragment === -1 ? rest : rest.slice(0, fragment)
}
