import {Formatter, Logger} from 'effect'
import {redactLogFields} from '@conciv/errors'

type Structured = ReturnType<typeof Logger.formatStructured.log>

function redactStructured(output: Structured): Structured {
  const {message, annotations, cause} = redactLogFields({
    message: output.message,
    annotations: output.annotations,
    cause: output.cause,
  })
  return {
    ...output,
    message,
    annotations: plain(annotations) ? annotations : {},
    cause: typeof cause === 'string' ? cause : undefined,
  }
}

function formatter(id: string, redacting: () => boolean) {
  return Logger.map(Logger.formatStructured, (structured) => {
    const output = redacting() ? redactStructured(structured) : structured
    const messages = Array.isArray(output.message) ? output.message : [output.message]
    return [
      ['timestamp', output.timestamp],
      ['level', output.level],
      ['run', id],
      ...messages.flatMap((value) => (plain(value) ? flatten(value) : [['message', value] as const])),
      ...(output.cause === undefined ? [] : [['cause', output.cause] as const]),
      ...flatten(output.spans),
      ...flatten(output.annotations),
    ]
      .map(([key, value]) => `${key}=${format(value)}`)
      .join(' ')
  })
}

function flatten(
  input: Record<string, unknown>,
  prefix = '',
  seen = new WeakSet<object>(),
): Array<readonly [string, unknown]> {
  if (seen.has(input)) return [[prefix, '[Circular]']]
  seen.add(input)
  const entries = Object.entries(input)
  if (entries.length === 0 && prefix) return [[prefix, input]]
  return entries.flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return plain(value) ? flatten(value, path, seen) : [[path, value] as const]
  })
}

function plain(input: unknown): input is Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return false
  const prototype = Object.getPrototypeOf(input)
  return prototype === Object.prototype || prototype === null
}

function format(input: unknown) {
  const value = typeof input === 'string' ? input : Formatter.format(input)
  return /^[^\s="\\]+$/.test(value) ? value : JSON.stringify(value)
}

export function stderrLogger(id: string, redacting: () => boolean) {
  return Logger.make((options) => {
    process.stderr.write(formatter(id, redacting).log(options) + '\n')
  })
}
