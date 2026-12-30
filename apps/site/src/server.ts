import * as Sentry from '@sentry/cloudflare'
import {sentryOptions} from './lib/sentry-options'
import handler from '@tanstack/react-start/server-entry'
import {wrapFetchWithSentry} from '@sentry/tanstackstart-react'

const worker: ExportedHandler<Env> = Sentry.withSentry(() => sentryOptions(), wrapFetchWithSentry(handler))

export default worker
