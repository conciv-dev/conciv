# Tool contract, in depth

Tools are added inside `ctx.tool.transform((editor) => ...)`. `editor.namespace({name, description})`
describes a group; `editor.add(definition)` adds one tool. Import `Tool` (for errors and types) from
`@conciv/protocol/schema/tool`, as the plugins conciv ships do, or from the promise entry
`@conciv/backend-plugin-api`; `@conciv/backend-plugin-api/effect` does not export it.

## Every field

The definition is `Tool.Info` and its options are `Tool.Options`
(`packages/protocol/src/schema/tool.ts:29-44`, `packages/protocol/src/schema/tool.ts:105-115`):

| Field                | Meaning                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `name`               | Letters, digits and `_`. With a namespace the tool is `<namespace>_<name>`.                                 |
| `description`        | What the tool does; the agent reads it to decide when to call it.                                           |
| `input`              | zod, any Standard Schema, an Effect Schema or a raw JSON Schema object. The engine checks the input.        |
| `output`             | The output schema. A result with `output` needs one.                                                        |
| `execute`            | `(input, context) => Effect<Result, Tool.Error>`; the promise entry returns a `Promise`.                    |
| `options.namespace`  | The group the tool belongs to.                                                                              |
| `options.codemode`   | Unset or `true`: code mode, the agent calls `external_<namespace>_<name>` from TypeScript. `false`: direct. |
| `options.pinned`     | Code mode only: the code-mode summary always lists the tool.                                                |
| `options.permission` | The action a `deny` rule matches to hide the tool. Defaults to the tool name.                               |

`context` carries `sessionId`, `agent`, `messageId`, the call `id`, `origin` (`chat` or `hub`),
`progress(update)` and an optional `cancel` effect (`packages/protocol/src/schema/tool.ts:14-22`).

The test runner's tools, from `packages/plugins/test-runner/src/tools.ts:10-37`:

```ts
const codeMode = {namespace: 'test_runner', codemode: true}
const direct = {namespace: 'test_runner', codemode: false}

function toolFailure(error: EvlogError) {
  return Effect.fail(Tool.toolError({message: error.message, error}))
}

export const register = Effect.fn('TestRunnerTools.register')(function* (
  ctx: Pick<Context, 'tool'>,
  manager: TestRunnerManager,
) {
  yield* ctx.tool.transform((editor) => {
    editor.namespace({
      name: 'test_runner',
      description: "The project's test runner: list the test files, run them or a pattern, read the last result.",
    })
    editor.add({
      name: 'list',
      description: 'List the test files without running them.',
      input: z.object({}),
      output: ListResultSchema,
      options: codeMode,
      execute: () =>
        manager.list(false).pipe(
          Effect.map((output) => ({output})),
          Effect.catchIf((error) => error.code === testRunnerErrors.RUNNER_UNAVAILABLE.code, toolFailure),
        ),
    })
```

## Name rule

Any character other than letters, digits, `_` and `-` becomes `_` (`normalizedName`,
`packages/backend-app-api/src/core/tool/runtime.ts:268`), so `dotted.ping` is `dotted_ping`. A `-` is
kept and then refused: `Invalid tool name: hyphen-ping` (`packages/backend-app-api/src/core/tool.ts:331-332`).
The engine logs `Skipping invalid tool registration`, leaves the tool out, and the plugin stays active.

## Results

Succeed with `{output}` (checked against `output`), or `{content}` with text, plus optional `metadata`.
`{output}` with no `output` schema fails the call with "Tool result declared output without an output
schema", and a tool with an `output` schema that returns no `output` fails with "Tool did not return its
declared output" (`packages/backend-app-api/src/core/tool/runtime.ts:33-42`).

## Errors

Fail the effect with a `Tool.Error` built by `Tool.makeError({message})` or
`Tool.toolError({message, metadata})` (`packages/protocol/src/schema/tool.ts:63-76`). Map a catalog
error once, at the edge. The TanStack plugin, from `packages/plugins/tanstack/src/tools.ts:150-154`:

```ts
      execute: () =>
        tanstack.buildErrors().pipe(
          Effect.map((output) => ({output})),
          Effect.mapError(bundlerFailure),
        ),
```

`Effect.catchIf((error) => error.code === myErrors.NAME.code, (error) => Effect.fail(Tool.toolError({message: error.message})))`
does the same for one catalog code, as `toolFailure` above; branch on `code`, never on a tag. In the promise entry, `throw Tool.toolError(...)`; any other thrown error
becomes a `Tool.Error` with its message.

## Approvals

A tool that changes real state asks first. Push an `ask` rule for its action to every agent, then assert
inside `execute` through the call's own context (`tool.permission.assert`, the second argument of `execute`); the
engine fills in the session, agent and call; the assert succeeds once the user allows and fails the call on a
deny. The iOS plugin, `ASKING_RULES` and `confirmed` from
`packages/plugins/ios/src/tools.ts:58-62` and `packages/plugins/ios/src/tools.ts:167-169`:

```ts
const ASKING_RULES: Permission.Rule[] = ['ios_build', 'ios_run'].map((action) => ({
  action,
  resource: '*',
  effect: 'ask',
}))
```

```ts
function confirmed(action: string, tool: Tool.Context) {
  return tool.permission.assert({action, resources: ['*'], save: ['*'], metadata: {}})
}
```

The rules go to every agent with `ctx.agent.transform` (`packages/plugins/ios/src/tools.ts:195`):

```ts
yield * ctx.agent.transform((editor) => editor.list().forEach((agent) => agent.permissions.push(...ASKING_RULES)))
```

The ask shows as a card in the chat. `fallback: 'ask'` asks even when the only rule that allows the
action is a catch-all `*` rule.

## Skills and prompt rules

`ctx.skill.transform((editor) => editor.add(info))` adds a `Skill.Info` (`id`, `name`, `description`,
`path`, `content`); see `info` in `packages/plugins/recorder/src/skill.ts:4-9`. A session `context` hook
adds text to the system prompt before every request. The iOS plugin, from
`packages/plugins/ios/src/tools.ts:250`:

```ts
yield * ctx.session.hook('context', (event) => Effect.sync(() => event.system.push({type: 'text', text: rules})))
```

## Page work belongs to the page plugin

A tool that acts on the user's page calls the page plugin's RPC (`ctx.rpc(PageDefinition)`, with
`Definition` imported from `@conciv/protocol/page`; `packages/plugins/tanstack/src/tools.ts:8,104`), which
runs the matching `PageOperation` the plugin's browser part added. The open tabs are the engine's, and the
platform picks the one a call runs in: declare `inTab: true` in the tool's options, and the platform adds an
optional `tabId` to the input the agent sees, takes the tab named, else the tab the call came from
(`context.browserTabId`), else the visible tab the user focused last, refuses the call when there is none, and calls `execute` without `tabId` and with the tab on `context.tab`
(`packages/backend-app-api/src/core/tool.ts:82-88`). The tool passes `context.tab.id` to the page and never
lists or picks a tab itself (`packages/plugins/tanstack/src/tools.ts:27,121`).

## Work that finishes later

A tool that starts work it answers later starts a job: `ctx.job.start({id, type, run, background: true,
recovery, metadata})` (`packages/backend-plugin-api/src/effect/job.ts`), with the call's owner in
`recovery.caller` (`{origin: tool.origin, client: tool.client}`), so the job stays the caller's across a restart.
Once it is backgrounded the tool hands its result to `ctx.job.deliver({id, sessionID, notice})`: the engine posts
the notice in the chat when the owner is the chat or the session's own agent, and keeps it for that hub client's
`wait_jobs` when the owner is an outside agent. The page plugin's queue is the example
(`packages/plugins/page/src/connection.ts`, `runQueue`).

## Sources

- `packages/protocol/src/schema/tool.ts`
- `packages/backend-app-api/src/core/tool.ts`
- `packages/backend-app-api/src/core/tool/runtime.ts`
- `packages/plugins/test-runner/src/tools.ts`
- `packages/plugins/recorder/src/skill.ts`
- `packages/plugins/tanstack/src/tools.ts`
- `packages/plugins/ios/src/tools.ts`
