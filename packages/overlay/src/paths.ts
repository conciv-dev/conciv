const PLAIN_KEY = /^[A-Za-z_$][\w$]*$/

export const ROOT_PATH = 'overlay'

export function keyPath(path: string, key: string): string {
  return PLAIN_KEY.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`
}

export function indexPath(path: string, index: number): string {
  return `${path}[${index}]`
}

export function preview(value: string): string {
  return value.length > 48 ? `${JSON.stringify(value.slice(0, 48))}...` : JSON.stringify(value)
}
