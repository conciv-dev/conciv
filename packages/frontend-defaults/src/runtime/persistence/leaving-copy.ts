import type {PlainLog} from '@internal/log'
import {z} from 'zod'
import {readSessionStorage} from './session-storage'

const LEAVING_COPY_PREFIX = 'conciv-draft-leaving:'

const LeavingCopySchema = z
  .string()
  .transform((raw, context): unknown => {
    try {
      return JSON.parse(raw)
    } catch {
      context.addIssue({code: 'custom', message: 'the leaving copy is not JSON'})
      return z.NEVER
    }
  })
  .pipe(z.object({stamp: z.number(), draft: z.unknown()}))

type LeavingCopy<T> = {stamp: number; draft: T}

export type LeavingCopies = {
  readonly keep: (name: string, draft: unknown) => void
  readonly drop: (name: string) => void
  readonly read: <T>(name: string, schema: z.ZodType<T>) => LeavingCopy<T> | undefined
  readonly settle: (name: string, writtenAt: number) => void
  readonly dropAll: () => void
}

function leavingKey(name: string): string {
  return `${LEAVING_COPY_PREFIX}${name}`
}

export function makeLeavingCopies(log: PlainLog): LeavingCopies {
  const drop = (name: string): void => {
    try {
      readSessionStorage(log)?.removeItem(leavingKey(name))
    } catch (error) {
      log.error('could not drop the leaving copy of a draft', {action: 'persistence', name, cause: error})
    }
  }

  const readRawCopy = (name: string): string | null => {
    try {
      return readSessionStorage(log)?.getItem(leavingKey(name)) ?? null
    } catch (error) {
      log.error('could not read the leaving copy of a draft', {action: 'persistence', name, cause: error})
      return null
    }
  }

  return {
    keep: (name, draft) => {
      try {
        readSessionStorage(log)?.setItem(leavingKey(name), JSON.stringify({stamp: Date.now(), draft}))
      } catch (error) {
        log.error('could not keep the leaving copy of a draft', {action: 'persistence', name, cause: error})
      }
    },
    drop,
    read: (name, schema) => {
      const raw = readRawCopy(name)
      if (raw === null) return undefined
      const parsed = LeavingCopySchema.pipe(z.object({stamp: z.number(), draft: schema})).safeParse(raw)
      if (parsed.success) return parsed.data
      log.error('the leaving copy of a draft is not a draft, dropped', {
        action: 'persistence',
        name,
        cause: parsed.error,
      })
      drop(name)
      return undefined
    },
    settle: (name, writtenAt) => {
      const raw = readRawCopy(name)
      if (raw === null) return
      const parsed = LeavingCopySchema.safeParse(raw)
      if (parsed.success && parsed.data.stamp >= writtenAt) return
      drop(name)
    },
    dropAll: () => {
      try {
        const storage = readSessionStorage(log)
        if (!storage) return
        Array.from({length: storage.length}, (_, index) => storage.key(index))
          .filter((key): key is string => key?.startsWith(LEAVING_COPY_PREFIX) ?? false)
          .forEach((key) => storage.removeItem(key))
      } catch (error) {
        log.error('could not drop the leaving copies of the drafts', {action: 'persistence', cause: error})
      }
    },
  }
}
