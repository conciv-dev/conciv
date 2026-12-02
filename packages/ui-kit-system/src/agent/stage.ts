import type {Agent, AgentComponent} from './agent.js'

type StagedChange = {ref: string; key?: string; value: unknown}

async function stageChanges(agent: Agent, changes: readonly StagedChange[]) {
  const {setterOf} = agent.registry.read()
  const onPage = (list: AgentComponent[] | {error: string}) =>
    Array.isArray(list)
      ? list.filter(
          (component) => !component.offPage && component.component !== 'more' && component.component !== 'closed',
        )
      : []
  const components = onPage(agent.snapshot())
  const find = async (ref: string) => {
    const match = (list: AgentComponent[]) =>
      list.find((component) => component.ref === ref) ?? list.find((component) => component.label === ref)
    return (
      match(components) ??
      match(onPage(await agent.query({within: ref}))) ??
      match(onPage(await agent.query({text: ref})))
    )
  }
  const applied: {ref: string; key: string; before: unknown; value: unknown}[] = []
  for (const change of changes) {
    const component = await find(change.ref)
    const key = change.key ?? 'value'
    if (!component || !component.actions.includes(setterOf(key))) {
      continue
    }
    const result = await agent.act({steps: [{ref: component.ref, action: setterOf(key), args: [change.value]}]})
    if (result.ok) {
      applied.push({ref: component.ref, key, before: component[key], value: change.value})
    }
  }
  const state = {reverted: false}
  const kept: readonly {ref: string; key: string; before: unknown; value: unknown}[] = applied
  return {
    applied: kept,
    async revert() {
      if (state.reverted) {
        return []
      }
      state.reverted = true
      const failed: typeof applied = []
      for (const change of applied.toReversed()) {
        const {ref, key, before} = change
        const hidden = before === '[redacted]' && !!agent.registry.read().entries.get(ref)?.secret
        const done = !hidden && (await agent.act({steps: [{ref, action: setterOf(key), args: [before]}]})).ok
        if (!done) {
          failed.push(change)
        }
      }
      return failed
    },
  }
}

export {stageChanges, type StagedChange}
