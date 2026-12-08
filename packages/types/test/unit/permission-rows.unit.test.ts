import {describe, expect, it} from 'vitest'
import {sandboxApprovalActivity} from '@tanstack/ai'
import {codeModeActivity} from '../../src/chat-event-types.js'
import {foldCodeModeRows} from '../../src/code-mode-rows.js'
import type {ChatMessage, ToolCallPart} from '../../src/chat-message-types.js'
import {
  foldPermissionRows,
  pendingAsks,
  permissionRowId,
  transitionPermission,
  type PermissionAsked,
  type PermissionRowContent,
  type PermissionRows,
} from '../../src/permission-rows.js'

describe('permission events become approval rows', () => {
  it('an ask opens a pending row, each answer settles it once, and other asks stay open', () => {
    const ask = (requestId: string, toolCallId?: string): PermissionAsked => ({
      requestId,
      sessionId: 'ses_1',
      title: 'Bash',
      ...(toolCallId === undefined ? {} : {toolCallId}),
      input: {command: `rm -r /tmp/${requestId}`},
      always: true,
    })
    const content = (state: PermissionRows, event: Parameters<typeof transitionPermission>[1]) => {
      const next = transitionPermission(state, event)
      return {
        state: next.state,
        rows: next.rows.map(({sessionId, chunk}) => ({
          sessionId,
          id: 'messageId' in chunk ? chunk.messageId : undefined,
          content: 'content' in chunk ? chunk.content : undefined,
        })),
      }
    }

    const first = content({}, {type: 'asked', ask: ask('per_1', 'toolu_1')})
    expect(first.rows).toEqual([
      {
        sessionId: 'ses_1',
        id: permissionRowId('per_1'),
        content: {
          approvalId: 'per_1',
          title: 'Bash',
          status: 'pending',
          detail: {toolCallId: 'toolu_1', input: {command: 'rm -r /tmp/per_1'}, always: true},
        },
      },
    ])
    expect(first.state).toEqual({per_1: ask('per_1', 'toolu_1')})
    expect(permissionRowId('per_1')).toBe('sandbox.approval:per_1')

    const both = content(first.state, {type: 'asked', ask: ask('per_2')})
    const once = content(both.state, {type: 'replied', requestId: 'per_1', reply: 'once'})
    expect(once.rows.map((row) => row.content)).toEqual([
      expect.objectContaining({status: 'granted', detail: expect.objectContaining({reply: 'once'})}),
    ])
    expect(once.state).toEqual({per_2: ask('per_2')})

    const always = content(content(once.state, {type: 'asked', ask: ask('per_3')}).state, {
      type: 'replied',
      requestId: 'per_3',
      reply: 'always',
    })
    expect(always.rows.map((row) => row.content)).toEqual([
      expect.objectContaining({status: 'granted', detail: expect.objectContaining({reply: 'always'})}),
    ])

    const rejected = content(always.state, {type: 'replied', requestId: 'per_2', reply: 'reject'})
    expect(rejected.rows.map((row) => row.content)).toEqual([
      {
        approvalId: 'per_2',
        title: 'Bash',
        status: 'denied',
        detail: {input: {command: 'rm -r /tmp/per_2'}, always: true},
      },
    ])
    expect(rejected.state).toEqual({})

    const stopped = content({per_4: ask('per_4')}, {type: 'cancelled', requestId: 'per_4'})
    expect(stopped.rows.map((row) => row.content)).toEqual([
      expect.objectContaining({status: 'denied', detail: expect.objectContaining({ended: 'cancelled'})}),
    ])

    const unknown = {per_5: ask('per_5')}
    expect(transitionPermission(unknown, {type: 'replied', requestId: 'per_x', reply: 'once'})).toEqual({
      state: unknown,
      rows: [],
    })
    expect(transitionPermission(unknown, {type: 'cancelled', requestId: 'per_x'})).toEqual({state: unknown, rows: []})
  })
})

describe('the thread reads asks and answers from its approval rows', () => {
  const row = (content: PermissionRowContent): ChatMessage => ({
    id: permissionRowId(content.approvalId),
    role: 'activity',
    parts: [{type: 'activity', activityType: sandboxApprovalActivity.activityType, content}],
  })
  const decided = (
    approvalId: string,
    toolCallId: string,
    status: PermissionRowContent['status'],
    reply?: 'once' | 'always',
  ): PermissionRowContent => ({
    approvalId,
    title: 'Bash',
    status,
    detail: {toolCallId, input: {}, always: true, ...(reply === undefined ? {} : {reply})},
  })
  const call = (id: string, name = 'Bash'): ToolCallPart => ({
    type: 'tool-call',
    id,
    name,
    arguments: '{}',
    state: 'input-complete',
  })
  const assistant = (id: string, parts: ToolCallPart[]): ChatMessage => ({id, role: 'assistant', parts})
  const calls = (messages: readonly ChatMessage[]) =>
    messages.flatMap((message) => message.parts.flatMap((part) => (part.type === 'tool-call' ? [part] : [])))

  it('pendingAsks lists the pending rows in thread order and skips a row it cannot read', () => {
    const messages: ChatMessage[] = [
      row({
        approvalId: 'per_1',
        title: 'Bash',
        status: 'pending',
        detail: {toolCallId: 'toolu_1', input: {a: 1}, always: true},
      }),
      row(decided('per_2', 'toolu_2', 'granted', 'once')),
      {
        id: permissionRowId('per_bad'),
        role: 'activity',
        parts: [
          {type: 'activity', activityType: sandboxApprovalActivity.activityType, content: {approvalId: 'per_bad'}},
        ],
      },
      row({
        approvalId: 'per_3',
        title: 'whiteboard_canvas_clear',
        status: 'pending',
        detail: {input: {}, always: false},
      }),
    ]

    expect(pendingAsks(messages)).toEqual([
      {approvalId: 'per_1', toolCallId: 'toolu_1', toolName: 'Bash', input: {a: 1}, permission: {always: true}},
      {
        approvalId: 'per_3',
        toolCallId: 'per_3',
        toolName: 'whiteboard_canvas_clear',
        input: {},
        permission: {always: false},
      },
    ])
  })

  it("foldPermissionRows puts each answer on its call, a program's child calls included, and leaves calls with no answer alone", () => {
    const program: ChatMessage = {
      id: 'codemode-cm_1',
      role: 'activity',
      parts: [
        {
          type: 'activity',
          activityType: codeModeActivity.activityType,
          content: {
            job: 'cm_1',
            toolCallId: 'exec_1',
            origin: 'chat',
            status: 'succeeded',
            calls: [
              {
                id: 'child_1',
                name: 'whiteboard_canvas_clear',
                args: {},
                status: 'succeeded',
                result: {},
                time: {start: 1, end: 2},
              },
            ],
            console: [],
          },
        },
      ],
    }
    const messages: ChatMessage[] = [
      assistant('a1', [call('toolu_1'), call('toolu_2'), call('toolu_3'), call('exec_1', 'execute_typescript')]),
      program,
      row(decided('per_1', 'toolu_1', 'granted', 'always')),
      row(decided('per_2', 'toolu_2', 'denied')),
      row({
        approvalId: 'per_3',
        title: 'Bash',
        status: 'pending',
        detail: {toolCallId: 'toolu_3', input: {}, always: true},
      }),
      row(decided('per_4', 'toolu_none', 'granted', 'once')),
      row(decided('per_5', 'child_1', 'granted', 'always')),
    ]

    const folded = calls(foldPermissionRows(foldCodeModeRows(messages)))

    expect(folded.find((part) => part.id === 'toolu_1')).toEqual(
      expect.objectContaining({
        approval: {id: 'per_1', needsApproval: true, approved: true},
        metadata: {permission: {reply: 'always'}},
      }),
    )
    expect(folded.find((part) => part.id === 'toolu_2')?.approval).toEqual({
      id: 'per_2',
      needsApproval: true,
      approved: false,
    })
    expect(folded.find((part) => part.id === 'toolu_3')).toEqual(call('toolu_3'))
    expect(folded.find((part) => part.id === 'child_1')).toEqual(
      expect.objectContaining({
        approval: {id: 'per_5', needsApproval: true, approved: true},
        metadata: expect.objectContaining({parentToolCallId: 'exec_1', permission: {reply: 'always'}}),
      }),
    )

    const unmatched = [assistant('a2', [call('toolu_9')]), row(decided('per_9', 'toolu_none', 'granted', 'once'))]
    expect(foldPermissionRows(unmatched)).toEqual(unmatched)
  })
})
