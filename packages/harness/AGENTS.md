# Harnesses

Rules for harness and test-runner adapters and the CLI permission asks. Repo-wide rules are in the root `AGENTS.md`.

## Harness & runner adapters

- A harness is `chatConfig(deps)` returning a published `@tanstack/ai-*` text adapter (+ optional
  `modelOptions`/`prepareMessages`) plus sidecars (`models`, `history`, `tty`, `commands`).
  Turns run through `chat()` with the conciv sandbox middleware; never spawn or
  decode a CLI yourself, and never special-case a CLI in core/widget.
- `HarnessAdapter` is capability-typed (`packages/protocol/src/harness-types.ts`): `transcriptHistory:
  true` ⇒ `history` required; `slashCommands` ≠ `'none'` ⇒ `commands` required, enforced at compile
  time. Add a harness by satisfying the capability contract.
- Harness workdirs are sandbox-virtual: the local-process sandbox root IS the cwd and adapters
  default to `/workspace`. Never pass a host-absolute cwd into an adapter config: it nests a junk
  `Users/...` tree inside the workspace and runs the CLI there.
- Test runners follow the same registry/stub pattern.

## CLI permission asks

- CLI commands are governed by each CLI's native permission mode (Claude Code runs `permissionMode: 'auto'`
  plus the ask rules `CLAUDE_ASK_RULES` in `packages/harness/src/claude/chat.ts`).
  When a CLI asks, the ask goes to conciv's permission service (`permission.assert`) with the CLI's tool call id and waits on the user's answer:
  Claude Code through its permission prompt tool on conciv's tool bridge, an ACP CLI (Gemini) through
  `onPermissionRequest`. An ask dies with its run (a stop, or a prompt call the CLI gives up on) and its `sandbox.approval` row reads cancelled.
  Codex never asks (`approvalPolicy: 'never'`); opencode's asks do not reach conciv (pending a ruling).
