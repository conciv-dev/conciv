import {z} from 'zod'

export const README_URL = new URL('../../README.md', import.meta.url)

export const SnapshotSchema = z.looseObject({
  body: z.looseObject({states: z.array(z.looseObject({state: z.string()}))}),
})
export const StateSchema = z.looseObject({body: z.looseObject({prompt: z.string()})})
export const CommitSchema = z.looseObject({
  outcomes: z.array(z.looseObject({report: z.looseObject({transition: z.string()})})),
})
export const StatusSchema = z.looseObject({
  head: z.string().nullable(),
  pending: z.array(z.string()),
  modules: z.array(
    z.looseObject({drift: z.boolean(), pending: z.boolean(), attribution: z.looseObject({status: z.string()})}),
  ),
})
