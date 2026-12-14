const {workerData} = require('node:worker_threads')

const loaded = import(workerData)

module.exports = async (task) => (await loaded).default(task)
