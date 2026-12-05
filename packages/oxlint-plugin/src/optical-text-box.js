const PADDING = /^p([tb])-(.+)$/
const FIXED_HEIGHT = /^h-(\d+(\.\d+)?|\[.+\])$/
const TEXT_SIZE = /^text-(\[\d.*\]|xs|sm|base|lg|\d?xl|chat-(micro|xs|sm|md|body|lg))$/

function readClassProblem(text) {
  const tokens = text.split(/\s+/)
  const top = tokens.map((token) => PADDING.exec(token)).find((match) => match?.[1] === 't')
  const bottom = tokens.map((token) => PADDING.exec(token)).find((match) => match?.[1] === 'b')
  if (top && bottom && top[2] !== bottom[2]) return 'unevenPadding'
  if (tokens.some((token) => FIXED_HEIGHT.test(token)) && tokens.some((token) => TEXT_SIZE.test(token))) {
    return 'fixedHeight'
  }
  return undefined
}

function check(context, node, text) {
  const messageId = readClassProblem(text)
  if (messageId) context.report({node, messageId})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      unevenPadding:
        'A text box pads its top and bottom by different amounts (`pt-a pb-b`). Pad it from its line with `pad-optical-<n>` and put the space between boxes on the parent as `gap`.',
      fixedHeight:
        'A text box has a fixed height (`h-<n>`) beside its text size. Its height is its line plus `pad-optical-<n>`; drop the `h-<n>`.',
    },
    schema: [],
  },
  createOnce(context) {
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(context, node, node.value)
      },
      TemplateLiteral(node) {
        check(context, node, node.quasis.map((quasi) => quasi.value.cooked ?? '').join(' '))
      },
    }
  },
}
