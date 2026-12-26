import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect, Redacted} from 'effect'
import type {contract, CredentialValueInput} from '@conciv/protocol'
import {engineErrors, coreErrors} from '@conciv/errors'
import {Credential, Integration} from '@conciv/backend-app-api'
import type * as CredentialSchema from '@conciv/protocol/schema/credential'
import {os, type EngineRpcContext} from './mount.js'
import {requireConnectable} from './integration.js'

const ok = {ok: true as const}

const placeholder = '<redacted>' as const

function redacted(value: Credential.Value): CredentialSchema.RedactedValue {
  if (value.type === 'key') return {...value, key: placeholder}
  if (value.type === 'oauth') return {...value, access: placeholder, refresh: placeholder}
  return value
}

function entries(credentials: Credential.Info[]): CredentialSchema.RedactedEntry[] {
  const selected = new Map(credentials.map((item) => [item.integrationId, item.id]))
  return credentials.map((item) => ({
    id: item.id,
    integrationId: item.integrationId,
    label: item.label,
    active: selected.get(item.integrationId) === item.id,
    value: redacted(item.value),
  }))
}

function redactedValue(value: CredentialValueInput): Credential.Value {
  if (value.type === 'key') return Credential.Key.make({...value, key: Redacted.make(value.key)})
  if (value.type === 'oauth')
    return Credential.OAuth.make({
      ...value,
      methodId: Integration.MethodId.make(value.methodId),
      refresh: Redacted.make(value.refresh),
      access: Redacted.make(value.access),
    })
  return Credential.External.make({...value, methodId: Integration.MethodId.make(value.methodId)})
}

export function credentialRouter(): ContractedRouter<typeof contract.credential, EngineRpcContext> {
  return {
    list: os.credential.list.handler(
      handlerGen(function* () {
        return entries(yield* Credential.Service.use((credential) => credential.all()))
      }),
    ),
    create: os.credential.create.handler(
      handlerGen(function* ({input}) {
        const integrationId = Integration.Id.make(input.integrationId)
        yield* requireConnectable(integrationId)
        const credential = yield* Credential.Service
        const id = input.id === undefined ? undefined : Credential.Id.make(input.id)
        if (id && (yield* credential.get(id)))
          return yield* Effect.fail(engineErrors.CONFLICT({message: `Credential already exists: ${id}`}))
        const created = yield* credential.create({
          id,
          integrationId,
          label: input.label,
          value: redactedValue(input.value),
          activate: input.activate,
        })
        const entry = entries(yield* credential.list(created.integrationId)).find((item) => item.id === created.id)
        if (!entry)
          return yield* Effect.fail(
            coreErrors.CREDENTIAL_STORE_FAILED({operation: `read back the new credential ${created.id}`}),
          )
        return entry
      }),
    ),
    update: os.credential.update.handler(
      handlerGen(function* ({input}) {
        yield* Credential.Service.use((credential) =>
          credential.update(Credential.Id.make(input.credentialId), {label: input.label}),
        )
        return ok
      }),
    ),
    activate: os.credential.activate.handler(
      handlerGen(function* ({input}) {
        yield* Credential.Service.use((credential) => credential.activate(Credential.Id.make(input.credentialId)))
        return ok
      }),
    ),
    remove: os.credential.remove.handler(
      handlerGen(function* ({input}) {
        yield* Integration.Service.use((integration) =>
          integration.connection.remove(Credential.Id.make(input.credentialId)),
        )
        return ok
      }),
    ),
  }
}
