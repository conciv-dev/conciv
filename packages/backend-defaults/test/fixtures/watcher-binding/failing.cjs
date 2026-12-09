module.exports = {
  subscribe: (directory, callback) => {
    setImmediate(() => callback(new Error('the watcher binding lost ' + directory), []))
    return Promise.resolve()
  },
  unsubscribe: () => Promise.resolve(),
}
