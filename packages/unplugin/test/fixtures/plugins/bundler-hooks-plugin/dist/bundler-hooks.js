export default (ctx) => {
  ctx.transform((code, id) =>
    id.endsWith('/src/greeting.js') ? `${code}\nexport const declaredStamp = 'the declared transform ran'\n` : null,
  )
  ctx.resolveId((source) => (source === 'virtual:declared' ? '\0virtual:declared' : null))
  ctx.load((id) => (id === '\0virtual:declared' ? "export const declaredGreeting = 'from the declaration'\n" : null))
}
