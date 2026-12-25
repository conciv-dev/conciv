document.body.append(
  Object.assign(document.createElement('p'), {
    textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
  }),
)
