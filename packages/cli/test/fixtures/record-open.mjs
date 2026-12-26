#!/usr/bin/env node
const [, , link = ''] = process.argv

await fetch(`${process.env.OPEN_RECORDER_URL}?link=${encodeURIComponent(link)}`)
