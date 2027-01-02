import {Definition} from '@conciv/protocol/page'
import type {QueryClient} from '@conciv/client/solid'
import {causeFrom, pageErrors} from './errors/errors.js'
import type {GrabFrame} from '@conciv/frontend-plugin-api/grab'
import type {Desktop, MountedSession} from '@conciv/frontend-plugin-api'
import type {LocateResult, Page, SourceLoc} from '@conciv/frontend-plugin-api/page'

export type OpenedSource = 'opened' | 'no-source' | 'failed'

export type SourceOpener = {
  locate: (element: Element) => Promise<LocateResult | null>
  symbolicate: (frames: readonly GrabFrame[]) => Promise<SourceLoc | null>
  desktop: Desktop | undefined
}

export function symbolicateInSession(routed: () => MountedSession | undefined, queryClient: QueryClient) {
  return (frames: Parameters<Page['symbolicate']>[0]['frames']) => {
    const session = routed()

    if (!session) return Promise.reject(pageErrors.SESSION_NOT_ROUTED())

    return queryClient.fetchQuery(
      session.server.client.rpc(Definition).symbolicate.queryOptions({input: {frames: [...frames]}}),
    )
  }
}

async function attempt<A>(run: () => Promise<A>): Promise<A> {
  try {
    return await run()
  } catch (cause) {
    throw pageErrors.SOURCE_OPEN_FAILED(causeFrom(cause))
  }
}

export async function openSource(
  opener: SourceOpener,
  {element, signal}: {element: Element; signal: AbortSignal},
): Promise<OpenedSource> {
  const located = await attempt(() => opener.locate(element))
  signal.throwIfAborted()
  if (!located) return 'no-source'
  const desktop = opener.desktop
  if (!desktop) return 'failed'
  const frames = located.frames.flatMap(({fileName, line, column}) =>
    fileName === undefined || line === undefined ? [] : [{fileName, line, column}],
  )
  const source = located.source ?? (frames.length > 0 ? await attempt(() => opener.symbolicate(frames)) : null)
  signal.throwIfAborted()
  if (!source) return 'no-source'
  await attempt(() => desktop.launch(source.file, {line: source.line, column: source.column}))
  return 'opened'
}
