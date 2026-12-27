import {walk} from './ast-walk.js'

const RECT_READS = ['getBoundingClientRect', 'getClientRects']

const HIT_TEST_READS = ['elementFromPoint', 'elementsFromPoint']

const OVERFLOW_PROPERTIES = ['clientHeight', 'clientWidth', 'scrollHeight', 'scrollWidth']

const BOX_PROPERTIES = ['offsetTop', 'offsetLeft', 'offsetWidth', 'offsetHeight']

const SCROLL_POSITIONS = ['scrollTop', 'scrollLeft']

const LAID_OUT_PROPERTIES = [
  'width',
  'height',
  'top',
  'left',
  'right',
  'bottom',
  'marginLeft',
  'marginTop',
  'marginRight',
  'marginBottom',
  'paddingLeft',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
]

const PRESENCE_FIELDS = ['width', 'height']

const LITERAL_MATCHERS = ['toBe', 'toEqual', 'toStrictEqual', 'toBeCloseTo']

const PRESENCE_MATCHERS = ['toBeGreaterThan', 'toBeGreaterThanOrEqual']

const COMPARISON_MATCHERS = ['toBeLessThan', 'toBeLessThanOrEqual']

function isStaticMember(node) {
  return node?.type === 'MemberExpression' && node.computed !== true
}

function memberPropertyName(node) {
  if (!isStaticMember(node)) return undefined
  return node.property?.name
}

function ancestors(node) {
  const chain = []
  for (let current = node?.parent; current; current = current.parent) chain.push(current)
  return chain
}

function matcherAround(node) {
  for (const parent of ancestors(node)) {
    if (parent.type !== 'CallExpression') continue
    const matcher = memberPropertyName(parent.callee)
    const known =
      matcher !== undefined &&
      (LITERAL_MATCHERS.includes(matcher) ||
        PRESENCE_MATCHERS.includes(matcher) ||
        COMPARISON_MATCHERS.includes(matcher))
    if (known) return {matcher, call: parent}
  }
  return undefined
}

function rectFieldOn(node) {
  const field = memberPropertyName(node.parent)
  return field === undefined ? undefined : field
}

function comparesTwoRects(call) {
  let rects = 0
  walk(call.arguments ?? [], (child) => {
    if (child.type === 'CallExpression' && RECT_READS.includes(memberPropertyName(child.callee) ?? '')) rects += 1
  })
  return rects > 0
}

function rectMessage(node) {
  const field = rectFieldOn(node)
  const found = matcherAround(node)
  if (found !== undefined && comparesTwoRects(found.call)) return {messageId: 'relationship'}
  if (
    found !== undefined &&
    PRESENCE_MATCHERS.includes(found.matcher) &&
    (field === undefined || PRESENCE_FIELDS.includes(field))
  )
    return {messageId: 'presence'}
  if (found !== undefined && LITERAL_MATCHERS.includes(found.matcher))
    return {messageId: 'token', data: {matcher: found.matcher}}
  return {messageId: 'rect'}
}

function isWrittenTo(node) {
  const parent = node.parent
  return parent?.type === 'AssignmentExpression' && parent.left === node
}

function readsComputedStyle(node) {
  if (node?.type !== 'CallExpression') return false
  const callee = node.callee
  if (callee?.type === 'Identifier') return callee.name === 'getComputedStyle'
  return memberPropertyName(callee) === 'getComputedStyle'
}

export default {
  meta: {
    type: 'problem',
    messages: {
      presence:
        'A rect read to ask whether something is on screen. Use await expect(locator).toBeVisible(), which says what a reader perceives and auto-retries.',
      token:
        'A rect compared with {{matcher}} against a number pins a design token in a test: it reds the day someone changes the token, and it names no behaviour. Have the component state the fact instead — the launcher tab carries data-edge for the edge it is docked at — and assert that attribute.',
      relationship:
        'A rect compared against another element\'s rect. If the behaviour is the relation itself ("the menu opens above its trigger"), keep it: it survives a token change. Otherwise assert the state the component reports. Never compare a rect field with a literal number.',
      rect: 'A test asserts what a reader perceives: a role, an accessible name, visible text, or a state the component states. Replace this rect read with await expect(locator).toBeVisible() for presence, or have the component state the fact declaratively — as the launcher tab does with data-edge — and assert that.',
      hitTest:
        '{{read}} asserts what covers a coordinate. Assert the state instead: the covered element is inert or hidden (toBeDisabled, not.toBeVisible), or the covering one is on top by the state it reports.',
      overflow:
        '{{read}} asks whether a box scrolls. Assert what the reader sees — the row that should be reachable is visible, or the control that appears when content overflows is shown — rather than the box model behind it.',
      scrolled:
        '{{read}} is where a box happens to sit in its scroller. Assert what the reader ends up seeing — the row they scrolled to is visible, or the thread states it reached its end — unless a reader scrolling is itself the subject.',
      resolved:
        'getComputedStyle(...).{{read}} reads the length the browser laid out, which is a pixel by another name. Assert what the reader perceives, or a fact the component states about itself, unless the page resolving its own CSS is itself the subject.',
      box: '{{read}} is layout arithmetic. Use the rect-free assertion for what it stands for: toBeVisible() for presence, or a state the component reports.',
    },
    schema: [],
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const read = memberPropertyName(node.callee)
        if (read === undefined) return
        if (RECT_READS.includes(read)) {
          const report = rectMessage(node)
          context.report({node, messageId: report.messageId, data: report.data ?? {}})
          return
        }
        if (HIT_TEST_READS.includes(read)) context.report({node, messageId: 'hitTest', data: {read: `${read}()`}})
      },
      MemberExpression(node) {
        const read = memberPropertyName(node)
        if (read === undefined) return
        if (OVERFLOW_PROPERTIES.includes(read)) context.report({node, messageId: 'overflow', data: {read}})
        if (BOX_PROPERTIES.includes(read)) context.report({node, messageId: 'box', data: {read}})
        if (SCROLL_POSITIONS.includes(read) && !isWrittenTo(node))
          context.report({node, messageId: 'scrolled', data: {read}})
        if (LAID_OUT_PROPERTIES.includes(read) && readsComputedStyle(node.object))
          context.report({node, messageId: 'resolved', data: {read}})
      },
    }
  },
}
