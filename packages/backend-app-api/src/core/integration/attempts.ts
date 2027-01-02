import {z} from 'zod'
import type * as Form from '../form.js'
import {Log} from '@internal/log/effect'
import {ChildProcess} from 'effect/process'
import * as Credential from '../credential.js'
import {EvlogError, findErrorDefinition} from 'evlog'
import {type LogSettings, unit} from '@internal/log/server'
import {isHttpClientError} from 'effect/http/HttpClientError'
import type * as Identifier from '@conciv/protocol/schema/identifier'
import {ChildProcessSpawner} from 'effect/process/ChildProcessSpawner'
import * as IntegrationSchema from '@conciv/protocol/schema/integration'
import {coreErrors, engineErrors, integrationErrors} from '@conciv/errors'
import type {AnswerCheck, OAuthAuthorization, OAuthImplementation} from './implementation.js'
import {
  Cause,
  Clock,
  Duration,
  Effect,
  Exit,
  Option,
  PlatformError,
  Redacted,
  Schedule,
  Schema,
  Scope,
  Stream,
  SynchronizedRef,
} from 'effect'

type Id = IntegrationSchema.Id
type MethodId = IntegrationSchema.MethodId
type AttemptId = IntegrationSchema.AttemptId

const attemptLifetime = Duration.toMillis(Duration.minutes(10))
const terminalRetention = Duration.toMillis(Duration.minutes(1))
const scrubInterval = Duration.seconds(30)

type AttemptTime = {created: number; expires: number}
type PendingAttempt = {
  status: 'pending'
  completing: boolean
  persisting: boolean
  authorization: OAuthAuthorization
  integrationId: Id
  methodId: MethodId
  label?: string
  scope: Scope.Closeable
  time: AttemptTime
}
type TerminalAttempt = {
  integrationId: Id
  removeAt: number
  time: AttemptTime
} & ({status: 'complete' | 'expired'} | {status: 'failed'; message: string})
type AttemptEntry = PendingAttempt | TerminalAttempt

type PendingCommandAttempt = {
  status: 'pending'
  integrationId: Id
  label?: string
  persisting: boolean
  scope: Scope.Closeable
  time: AttemptTime
}
type CommandAttemptEntry = PendingCommandAttempt | TerminalAttempt

type AttemptRef<Pending> = SynchronizedRef.SynchronizedRef<Map<AttemptId, Pending | TerminalAttempt>>

type AttemptInput = {readonly integrationId: Id; readonly attemptId: AttemptId}

export interface AttemptDeps {
  readonly scope: Scope.Scope
  readonly ids: Identifier.Maker
  readonly spawner: ChildProcessSpawner['Service']
  readonly createCredential: (
    input: Parameters<Credential.Interface['create']>[0],
  ) => Effect.Effect<Credential.Info, EvlogError>
  readonly oauthMethod: (integrationId: Id, methodId: MethodId) => OAuthImplementation | undefined
  readonly commandMethod: (integrationId: Id, methodId: MethodId) => IntegrationSchema.CommandMethod | undefined
  readonly answerError: AnswerCheck
}

const errorType = (cause: unknown) =>
  cause instanceof Error && typeof cause.constructor === 'function' ? cause.constructor.name : typeof cause

export const authorize = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.tapError((cause) => Log.error('integration authorization failed', {errorType: errorType(cause)})),
    Effect.mapError((cause) => authorizationError(cause)),
  )

export function authorizationError(cause: unknown): EvlogError {
  return integrationErrors.AUTHORIZATION({reason: 'Authentication failed', internal: {errorType: errorType(cause)}})
}

export const answerRefused = (reason: string) => integrationErrors.AUTHORIZATION({reason})

const signInFailureWith = (internal: Record<string, string | number>) => (why: string, fix: string) =>
  integrationErrors.AUTHORIZATION({reason: `${why} ${fix}`, why, fix, internal})

type SignInFailure = ReturnType<typeof integrationErrors.AUTHORIZATION>

const providerError = z
  .object({error: z.unknown(), code: z.unknown(), status: z.unknown(), cause: z.unknown()})
  .partial()
const networkCode = z.enum(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'EHOSTUNREACH'])
const knownSignal = z.union([
  z.int().min(100).max(599),
  networkCode,
  z.enum([
    'invalid_grant',
    'access_denied',
    'invalid_client',
    'ETIMEDOUT',
    'TransportError',
    'EncodeError',
    'InvalidUrlError',
    'DecodeError',
    'EmptyBodyError',
  ]),
])

function providerSignal(error: unknown) {
  if (isHttpClientError(error)) {
    const {reason} = error
    return reason._tag === 'StatusCodeError' ? reason.response.status : reason._tag
  }
  if (Cause.isTimeoutError(error)) return 'ETIMEDOUT'
  if (error instanceof SyntaxError || error instanceof z.ZodError || Schema.isSchemaError(error)) return 'DecodeError'
  if (typeof error === 'string') return error
  const fields = providerError.safeParse(error).data
  return fields?.error ?? fields?.code ?? fields?.status ?? providerError.safeParse(fields?.cause).data?.code
}

function oauthFailure(error: unknown) {
  const signal = knownSignal.safeParse(providerSignal(error)).data ?? 'Unknown'
  const signInFailure = signInFailureWith({errorType: errorType(error), signal})
  if (signal === 'invalid_grant')
    return signInFailure('The provider rejected the authorization grant.', 'Start sign-in again to get a new code.')
  if (signal === 'access_denied' || signal === 401 || signal === 403)
    return signInFailure('The provider denied access.', 'Check which account has access and sign in again.')
  if (signal === 'invalid_client')
    return signInFailure(
      'The provider rejected the integration’s credentials.',
      'Check the OAuth client configuration.',
    )
  if (signal === 'ETIMEDOUT')
    return signInFailure('The sign-in request timed out.', 'Check your connection and try again.')
  if (signal === 'TransportError' || networkCode.safeParse(signal).success)
    return signInFailure(
      'The engine could not reach the sign-in provider.',
      'Check the engine’s network connection and try again.',
    )
  if (signal === 'DecodeError' || signal === 'EmptyBodyError')
    return signInFailure(
      'The integration could not read the sign-in response.',
      'Check the integration settings and try again.',
    )
  return signInFailure(
    'The integration could not finish OAuth sign-in.',
    'Start sign-in again or contact the integration maintainer.',
  )
}

function commandFailure(error: PlatformError.PlatformError | SignInFailure) {
  if (!PlatformError.isPlatformError(error)) return error
  const signInFailure = signInFailureWith({errorType: errorType(error), signal: error.reason._tag})
  switch (error.reason._tag) {
    case 'NotFound':
      return signInFailure(
        'The authentication command was not found.',
        'Check that it is installed on the engine’s PATH.',
      )
    case 'PermissionDenied':
      return signInFailure(
        'The engine lacks permission to run the authentication command.',
        'Check the executable permissions.',
      )
    default:
      return signInFailure('The engine could not run the authentication command.', 'Check the command and try again.')
  }
}

function credentialFailure(cause: Cause.Cause<EvlogError>) {
  const error = Cause.squash(cause)
  const signal = EvlogError.isEvlogError(error) && error.code ? findErrorDefinition(error.code)?.code : undefined
  const internal = {errorType: errorType(error), signal}
  if (engineErrors.HOME_UNREACHABLE.is(error)) return engineErrors.HOME_UNREACHABLE({internal})
  return coreErrors.CREDENTIAL_STORE_FAILED({
    internal,
    operation: 'save the sign-in credential.',
    why: 'The credential was obtained but the engine could not finish saving it.',
  })
}

const logFailedAttempt = (attemptId: AttemptId, integrationId: Id, cause: EvlogError) =>
  Log.error('integration attempt failed', {attemptId, integrationId, cause, ...cause.internal})

function attemptStatus(attempt: AttemptEntry | CommandAttemptEntry): IntegrationSchema.AttemptStatus {
  const {status, time} = attempt
  return status === 'failed' ? {status, time, message: attempt.message} : {status, time}
}

export const makeAttempts = Effect.fnUntraced(function* (deps: AttemptDeps) {
  const {scope} = deps
  const engineContext = yield* Effect.context<LogSettings.Interface>()
  const attempts = SynchronizedRef.makeUnsafe(new Map<AttemptId, AttemptEntry>())
  const commandAttempts = SynchronizedRef.makeUnsafe(new Map<AttemptId, CommandAttemptEntry>())

  const close = (attemptScope: Scope.Closeable) =>
    Scope.close(attemptScope, Exit.void).pipe(Effect.forkIn(scope, {startImmediately: true}), Effect.asVoid)

  const claim = Effect.fnUntraced(function* <Pending extends PendingAttempt | PendingCommandAttempt>(
    ref: AttemptRef<Pending>,
    attemptId: AttemptId,
    exit: Exit.Exit<unknown, SignInFailure>,
  ) {
    const now = yield* Clock.currentTimeMillis
    const failure = Exit.isFailure(exit)
      ? Option.getOrElse(Cause.findErrorOption(exit.cause), () =>
          signInFailureWith({errorType: errorType(Cause.squash(exit.cause))})(
            'Sign-in stopped before it finished.',
            'Start sign-in again.',
          ),
        )
      : undefined
    const attempt = yield* SynchronizedRef.modify(ref, (current) => {
      const match = current.get(attemptId)
      if (!match || match.status !== 'pending' || match.persisting) return [undefined, current]
      const next: Pending | TerminalAttempt = !failure
        ? {...match, persisting: true}
        : {
            status: 'failed',
            message: failure.message,
            integrationId: match.integrationId,
            time: match.time,
            removeAt: now + terminalRetention,
          }
      return [match, new Map(current).set(attemptId, next)]
    })
    if (attempt && failure) {
      yield* logFailedAttempt(attemptId, attempt.integrationId, failure)
      yield* close(attempt.scope)
    }
    return attempt
  })

  const record = Effect.fnUntraced(function* <Pending extends PendingAttempt | PendingCommandAttempt>(
    ref: AttemptRef<Pending>,
    attemptId: AttemptId,
    attempt: Pending,
    persistence: Exit.Exit<void, EvlogError>,
  ) {
    const settledAt = yield* Clock.currentTimeMillis
    const failure = Exit.isFailure(persistence) ? credentialFailure(persistence.cause) : undefined
    const details = {integrationId: attempt.integrationId, time: attempt.time, removeAt: settledAt + terminalRetention}
    const terminal: TerminalAttempt = failure
      ? {...details, status: 'failed', message: failure.message}
      : {...details, status: 'complete'}
    if (failure) yield* logFailedAttempt(attemptId, attempt.integrationId, failure)
    yield* SynchronizedRef.update(ref, (current) => new Map(current).set(attemptId, terminal))
  })

  const settle = Effect.fn('Integration.oauth.settle')(function* (
    attemptId: AttemptId,
    exit: Exit.Exit<Credential.OAuth, SignInFailure>,
  ) {
    const attempt = yield* claim(attempts, attemptId, exit)
    if (!attempt || Exit.isFailure(exit)) return
    yield* Effect.gen(function* () {
      const persistence = yield* Effect.suspend(() => {
        const implementation = deps.oauthMethod(attempt.integrationId, attempt.methodId)
        return deps.createCredential({
          integrationId: attempt.integrationId,
          label: attempt.label ?? implementation?.label?.(exit.value),
          value: exit.value,
        })
      }).pipe(Effect.asVoid, Effect.exit)
      yield* record(attempts, attemptId, attempt, persistence)
      yield* persistence
    }).pipe(Effect.ensuring(close(attempt.scope)))
  }, Effect.uninterruptible)

  const settleCommand = Effect.fn('Integration.command.settle')(function* (
    attemptId: AttemptId,
    exit: Exit.Exit<Redacted.Redacted<string>, SignInFailure>,
  ) {
    const attempt = yield* claim(commandAttempts, attemptId, exit)
    if (!attempt || Exit.isFailure(exit)) return
    const persistence = yield* deps
      .createCredential({
        integrationId: attempt.integrationId,
        label: attempt.label,
        value: Credential.Key.make({type: 'key', key: exit.value}),
      })
      .pipe(Effect.asVoid, Effect.exit)
    yield* record(commandAttempts, attemptId, attempt, persistence)
    yield* close(attempt.scope)
  }, Effect.uninterruptible)

  const scrub = Effect.fnUntraced(function* <Pending extends PendingAttempt | PendingCommandAttempt>(
    ref: AttemptRef<Pending>,
    expire: (attemptId: AttemptId, attempt: Pending) => Effect.Effect<void>,
  ) {
    const now = yield* Clock.currentTimeMillis
    const expired = yield* SynchronizedRef.modify(ref, (current) => {
      const next = new Map(current)
      const closed: [AttemptId, Pending][] = []
      for (const [id, attempt] of current) {
        if (attempt.status === 'pending' && !attempt.persisting && attempt.time.expires <= now) {
          closed.push([id, attempt])
          next.set(id, {
            status: 'expired',
            integrationId: attempt.integrationId,
            time: attempt.time,
            removeAt: now + terminalRetention,
          })
          continue
        }
        if (attempt.status !== 'pending' && attempt.removeAt <= now) next.delete(id)
      }
      return [closed, next]
    })
    yield* Effect.forEach(expired, ([id, attempt]) => expire(id, attempt), {discard: true})
  })

  const cancel = Effect.fnUntraced(function* <Pending extends PendingAttempt | PendingCommandAttempt>(
    ref: AttemptRef<Pending>,
    input: AttemptInput,
    before: Effect.Effect<void> = Effect.void,
  ) {
    const attempt = yield* SynchronizedRef.modify(ref, (current) => {
      const match = current.get(input.attemptId)
      if (!match || match.integrationId !== input.integrationId || match.status !== 'pending' || match.persisting)
        return [undefined, current]
      const next = new Map(current)
      next.delete(input.attemptId)
      return [match, next]
    })
    if (!attempt) return
    yield* before
    yield* Scope.close(attempt.scope, Exit.void)
  })

  yield* scrub(attempts, (attemptId, attempt) =>
    Log.info('integration oauth attempt closed', {
      integrationId: attempt.integrationId,
      attemptId,
      reason: 'expired',
    }).pipe(Effect.andThen(close(attempt.scope))),
  ).pipe(unit('integration.expire-attempts'), Effect.repeat(Schedule.spaced(scrubInterval)), Effect.forkIn(scope))
  yield* scrub(commandAttempts, (_, attempt) => close(attempt.scope)).pipe(
    unit('integration.expire-attempts'),
    Effect.repeat(Schedule.spaced(scrubInterval)),
    Effect.forkIn(scope),
  )

  const connectOAuth = Effect.fn('Integration.oauth.connect')(function* (input: {
    readonly integrationId: Id
    readonly methodId: MethodId
    readonly answer?: Form.Answer
    readonly label?: string
  }) {
    const method = deps.oauthMethod(input.integrationId, input.methodId)
    if (!method) {
      return yield* Effect.die(new Error(`OAuth method not found: ${input.integrationId}/${input.methodId}`))
    }
    const answer = input.answer ?? {}
    const invalid = deps.answerError(method.method.form, answer)
    if (invalid) return yield* Effect.fail(answerRefused(invalid))
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const attemptScope = yield* Scope.fork(scope)
        return yield* Effect.gen(function* () {
          const authorization = yield* restore(authorize(method.authorize(answer)).pipe(Scope.provide(attemptScope)))
          const id = IntegrationSchema.AttemptId.create(deps.ids)
          const created = yield* Clock.currentTimeMillis
          const time = {created, expires: authorization.expiresAt ?? created + attemptLifetime}
          yield* SynchronizedRef.update(attempts, (current) =>
            new Map(current).set(id, {
              status: 'pending',
              completing: authorization.mode === 'auto',
              persisting: false,
              authorization,
              integrationId: input.integrationId,
              methodId: input.methodId,
              label: input.label,
              scope: attemptScope,
              time,
            }),
          )
          if (authorization.mode === 'auto') {
            yield* authorization.callback.pipe(
              Effect.mapError(oauthFailure),
              Effect.interruptible,
              Effect.exit,
              Effect.flatMap((exit) => settle(id, exit)),
              unit('integration.attempt', {fields: {integrationId: input.integrationId}}),
              Effect.updateContext<never, LogSettings.Interface>(() => engineContext),
              Effect.forkIn(attemptScope, {startImmediately: true}),
            )
          }
          return IntegrationSchema.Attempt.make({
            attemptId: id,
            url: authorization.url,
            instructions: authorization.instructions,
            mode: authorization.mode,
            ...(authorization.mode === 'auto' && authorization.submit ? {paste: true as const} : {}),
            time,
          })
        }).pipe(Effect.onError((cause) => Scope.close(attemptScope, Exit.failCause(cause))))
      }),
    )
  })

  const connectCommand = Effect.fn('Integration.command.connect')(function* (input: {
    readonly integrationId: Id
    readonly methodId: MethodId
    readonly label?: string
  }) {
    const method = deps.commandMethod(input.integrationId, input.methodId)
    const program = method?.command[0]
    if (!method || program === undefined) {
      return yield* Effect.die(new Error(`Command method not found: ${input.integrationId}/${input.methodId}`))
    }

    const attemptScope = yield* Scope.fork(scope)
    const attemptId = IntegrationSchema.AttemptId.create(deps.ids)
    const created = yield* Clock.currentTimeMillis
    const time = {created, expires: created + attemptLifetime}
    yield* SynchronizedRef.update(commandAttempts, (current) =>
      new Map(current).set(attemptId, {
        status: 'pending',
        integrationId: input.integrationId,
        label: input.label,
        persisting: false,
        scope: attemptScope,
        time,
      }),
    )

    yield* Effect.gen(function* () {
      const handle = yield* deps.spawner.spawn(
        ChildProcess.make(program, method.command.slice(1), {
          extendEnv: true,
          stdin: 'ignore',
        }),
      )
      const [output, stderrBytes] = yield* Effect.all(
        [
          handle.stdout.pipe(
            Stream.runFoldEffect(
              () => Buffer.alloc(0),
              (bytes, chunk) =>
                bytes.length + chunk.byteLength > 1024 * 1024
                  ? Effect.fail(
                      signInFailureWith({signal: 'OutputTooLarge'})(
                        'The authentication command returned more than one MiB.',
                        'Configure it to print only the credential.',
                      ),
                    )
                  : Effect.succeed(Buffer.concat([bytes, chunk])),
            ),
          ),
          handle.stderr.pipe(
            Stream.runFold(
              () => 0,
              (count, chunk) => count + chunk.byteLength,
            ),
          ),
        ],
        {concurrency: 2},
      )
      const exitCode = yield* handle.exitCode
      if (exitCode !== 0) {
        const details = {methodId: input.methodId, exitCode, stderrBytes}
        yield* Log.warn('authentication command failed', {attemptId, integrationId: input.integrationId, ...details})
        return yield* Effect.fail(
          signInFailureWith(details)(
            `The authentication command exited with code ${exitCode}.`,
            'Check the command’s sign-in settings and try again.',
          ),
        )
      }
      const credential = Redacted.make(output.toString('utf8').trim())
      if (!Redacted.value(credential))
        return yield* Effect.fail(
          signInFailureWith({signal: 'EmptyOutput'})(
            'The authentication command returned no credential.',
            'Configure it to print the credential to standard output.',
          ),
        )
      return credential
    }).pipe(
      Scope.provide(attemptScope),
      Effect.mapError(commandFailure),
      Effect.interruptible,
      Effect.exit,
      Effect.flatMap((exit) => settleCommand(attemptId, exit)),
      unit('integration.attempt', {fields: {integrationId: input.integrationId}}),
      Effect.updateContext<never, LogSettings.Interface>(() => engineContext),
      Effect.forkIn(attemptScope, {startImmediately: true}),
    )

    return IntegrationSchema.CommandAttempt.make({attemptId, time})
  }, Effect.uninterruptible)

  const oauth = {
    connect: connectOAuth,
    status: Effect.fn('Integration.oauth.status')(function* (input: AttemptInput) {
      const attempt = (yield* SynchronizedRef.get(attempts)).get(input.attemptId)
      if (!attempt || attempt.integrationId !== input.integrationId)
        return yield* Effect.fail(integrationErrors.ATTEMPT_NOT_FOUND(input))
      return attemptStatus(attempt)
    }),
    complete: Effect.fn('Integration.oauth.complete')(function* (input: AttemptInput & {readonly code?: string}) {
      const attempt = yield* SynchronizedRef.modify(attempts, (current) => {
        const match = current.get(input.attemptId)
        if (!match || match.integrationId !== input.integrationId) return [undefined, current]
        if (match.status !== 'pending' || match.completing) return [match, current]
        if (match.authorization.mode === 'code' && input.code === undefined) return [match, current]
        return [match, new Map(current).set(input.attemptId, {...match, completing: true})]
      })
      if (!attempt)
        return yield* Effect.fail(
          integrationErrors.ATTEMPT_NOT_FOUND({integrationId: input.integrationId, attemptId: input.attemptId}),
        )
      if (attempt.status !== 'pending') return
      const authorization = attempt.authorization
      if (authorization.mode === 'auto' && authorization.submit && input.code !== undefined)
        return yield* authorize(authorization.submit(input.code))
      if (authorization.mode === 'code' && input.code === undefined) {
        return yield* Effect.fail(integrationErrors.CODE_REQUIRED({attemptId: input.attemptId}))
      }
      if (attempt.completing)
        return yield* Effect.die(new Error(`OAuth attempt already completing: ${input.attemptId}`))
      const callback = authorization.mode === 'auto' ? authorization.callback : authorization.callback(input.code ?? '')
      const exit = yield* callback.pipe(Effect.mapError(oauthFailure), Effect.exit)
      yield* settle(input.attemptId, exit)
      if (Exit.isFailure(exit)) return yield* exit
    }),
    cancel: Effect.fn('Integration.oauth.cancel')((input: AttemptInput) =>
      cancel(
        attempts,
        input,
        Log.info('integration oauth attempt closed', {
          integrationId: input.integrationId,
          attemptId: input.attemptId,
          reason: 'cancelled',
        }),
      ),
    ),
  }

  const command = {
    connect: connectCommand,
    status: Effect.fn('Integration.command.status')(function* (input: AttemptInput) {
      const attempt = (yield* SynchronizedRef.get(commandAttempts)).get(input.attemptId)
      if (!attempt || attempt.integrationId !== input.integrationId)
        return yield* Effect.fail(integrationErrors.ATTEMPT_NOT_FOUND(input))
      return attemptStatus(attempt)
    }),
    cancel: Effect.fn('Integration.command.cancel')((input: AttemptInput) => cancel(commandAttempts, input)),
  }

  return {oauth, command}
})
