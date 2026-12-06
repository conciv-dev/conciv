import type {
  JobBlockInput,
  JobBlockResult,
  JobInfo,
  JobNotice,
  JobRecovery,
  JobWaitInput,
  JobWaitResult,
} from '../effect/job.js'
import type {SessionId} from '@conciv/protocol/schema/session-id'

export type JobStartInput = {
  readonly id: string
  readonly type: string
  readonly title?: string
  readonly metadata?: Record<string, unknown>
  readonly recovery?: JobRecovery
  readonly background?: boolean
  readonly run: () => Promise<string>
  readonly cancel?: () => Promise<void>
}

export interface JobDomain {
  readonly start: (input: JobStartInput) => Promise<JobInfo>
  readonly get: (id: string) => Promise<JobInfo | undefined>
  readonly wait: (input: JobWaitInput) => Promise<JobWaitResult>
  readonly block: (input: JobBlockInput) => Promise<JobBlockResult | undefined>
  readonly background: (id: string) => Promise<JobInfo | undefined>
  readonly cancel: (id: string) => Promise<JobInfo | undefined>
  readonly completeBackground: (notificationID: string) => Promise<void>
  readonly deliver: (input: {
    readonly id: string
    readonly sessionID: SessionId
    readonly notice: (info: JobInfo) => Promise<JobNotice>
  }) => Promise<void>
}
