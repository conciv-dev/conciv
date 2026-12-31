export type EscapeLog = {readonly error: (event: Record<string, unknown>) => void}

export type Escapes = {
  readonly around: <A extends readonly unknown[]>(work: (...args: A) => unknown) => (...args: A) => void
  readonly dropped: (work: () => unknown) => void
}

const NOTHING = 0

const ONCE = 1

const AGAIN = 2

const EXAMPLES_SHOWN = 3

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export const createEscapes = (input: {readonly log: EscapeLog; readonly action: string}): Escapes => {
  const examples: string[] = []
  const held = {count: NOTHING, told: NOTHING}
  const escaped = (error: unknown): void => {
    held.count += ONCE
    const example = said(error)
    const fresh = examples.length < EXAMPLES_SHOWN && !examples.includes(example)
    if (fresh) examples.push(example)
    if (!fresh && held.count < held.told * AGAIN) return
    held.told = held.count
    input.log.error({
      message: 'the design plugin threw in work nothing awaits, so this line is the only reader of it',
      action: input.action,
      count: held.count,
      examples: [...examples],
      error,
    })
  }
  const around =
    <A extends readonly unknown[]>(work: (...args: A) => unknown) =>
    (...args: A): void => {
      try {
        const answer = work(...args)
        if (answer instanceof Promise) void answer.catch(escaped)
      } catch (error) {
        escaped(error)
      }
    }
  return {around, dropped: (work) => void around(work)()}
}
