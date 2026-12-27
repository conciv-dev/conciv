#!/usr/bin/env node
const [, , url = ''] = process.argv

await fetch(`${process.env.OPEN_BROWSER_REPORT_URL}?url=${encodeURIComponent(url)}`)
