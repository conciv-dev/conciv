import {z} from 'zod'
import type {Page} from '@playwright/test'
import {makeRpcClient} from '@conciv/client'
import {recordedEngineBase, testProjectDir} from './login.js'

const TreeNodeSchema = z.looseObject({
  component: z.string(),
  get children() {
    return z.array(TreeNodeSchema).default([])
  },
})

export type PageTreeNode = z.infer<typeof TreeNodeSchema>

const TreeSchema = z.looseObject({nodes: z.array(TreeNodeSchema).default([])})

const SourceSchema = z.looseObject({file: z.string(), line: z.number(), column: z.number().optional()})

const LocatedSchema = z.looseObject({
  component: z.string().nullable().optional(),
  exact: z.boolean().optional(),
  source: SourceSchema.optional(),
})

export type LocatedComponent = z.infer<typeof LocatedSchema>

type EngineRpc = ReturnType<typeof makeRpcClient>

function engineRpc(): EngineRpc {
  const engine = recordedEngineBase(testProjectDir())
  return makeRpcClient(engine.base, {token: engine.token})
}

async function actingTabId(rpc: EngineRpc, page: Page) {
  const {tabs} = await rpc.tabs.list({})
  const href = page.url()
  const acting = tabs.find((tab) => tab.url === href)
  if (acting === undefined)
    throw new Error(
      `the engine lists no browser tab at ${href}, so a page tool has nothing to act in; it lists ${tabs.length === 0 ? 'no tab at all' : tabs.map((tab) => tab.url).join(', ')}`,
    )
  return acting.id
}

async function callPageTool(page: Page, name: string, input: Record<string, unknown>): Promise<unknown> {
  const rpc = engineRpc()
  const [{sessionId}, tabId] = await Promise.all([rpc.sessions.resolve({}), actingTabId(rpc, page)])
  return rpc.registry.invoke({name, input: {...input, tabId}}, {context: {concivSessionId: sessionId}})
}

export async function locateThroughPageTool(page: Page, selector: string): Promise<LocatedComponent> {
  return LocatedSchema.parse(await callPageTool(page, 'page_locate', {selector}))
}

function flattened(nodes: readonly PageTreeNode[]): readonly PageTreeNode[] {
  return nodes.flatMap((node) => [node, ...flattened(node.children)])
}

export async function treeThroughPageTool(page: Page, selector?: string): Promise<readonly PageTreeNode[]> {
  const walked = TreeSchema.parse(await callPageTool(page, 'page_tree', selector === undefined ? {} : {selector}))
  return flattened(walked.nodes)
}
