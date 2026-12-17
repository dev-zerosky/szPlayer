const fs = require('node:fs/promises')
const path = require('node:path')
const formats = ['srt', 'vtt', 'smi', 'sami']
const maxBytes = 5 * 1024 * 1024
const maxCues = 100000

function decode(data) {
  if (data[0] === 255 && data[1] === 254) return new TextDecoder('utf-16le').decode(data)
  if (data[0] === 254 && data[1] === 255) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('euc-kr').decode(data)
  }
}

function plain(text) {
  // A malformed tag must stop at the next opener, never rescan the rest of the file.
  return text.replace(/<br\s*\/?>/gi, '\n').replace(/<[^<>\n]*>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
}

function parse(text) {
  text = text.replace(/\r\n?/g, '\n').trim()
  const cues = []
  const add = (start, end, body) => {
    if (cues.length >= maxCues) throw Error('Too many subtitle cues')
    const line = plain(body)
    if (line.length > 16384) throw Error('Subtitle cue too long')
    if (line && Number.isFinite(start) && Number.isFinite(end) && end > start) {
      cues.push({ start, end, text: line })
    }
  }
  let previous
  for (const match of text.matchAll(/<sync\b[^<>]*>/gi)) {
    const timestamp = /\bstart\s*=\s*["']?(\d+)/i.exec(match[0])
    if (!timestamp) continue
    const start = Number(timestamp[1]) / 1000
    if (previous) add(previous.start, start, text.slice(previous.offset, match.index))
    previous = { start, offset: match.index + match[0].length }
  }
  if (previous) {
    add(previous.start, previous.start + 5, text.slice(previous.offset))
  } else {
    const time = value => value.replace(',', '.').split(':').reduce((n, v) => 60 * n + Number(v), 0)
    for (const block of text.split(/\n[ \t]*\n+/)) {
      const match = block.match(/^[ \t]*((?:\d+:)?\d\d:\d\d[.,]\d+)[ \t]+-->[ \t]+((?:\d+:)?\d\d:\d\d[.,]\d+).*\n([\s\S]+)/m)
      if (match) add(time(match[1]), time(match[2]), match[3])
    }
  }
  return cues.sort((a, b) => a.start - b.start)
}

async function load(file) {
  if (!formats.includes(path.extname(file).slice(1).toLowerCase())) throw Error('Unsupported subtitle')
  const info = await fs.lstat(file)
  if (!info.isFile() || info.size > maxBytes) throw Error('Invalid subtitle file')
  const handle = await fs.open(file, 'r')
  let data
  try {
    data = Buffer.alloc(info.size + 1)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== info.size) throw Error('Subtitle size changed')
  } finally {
    await handle.close()
  }
  const cues = parse(decode(data.subarray(0, info.size)))
  if (!cues.length) throw Error('Empty subtitles')
  return { name: path.basename(file), cues }
}

async function find(video) {
  const { dir, name } = path.parse(video)
  for (const extension of formats) {
    try {
      return await load(path.join(dir, name + '.' + extension))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return null
}

module.exports = { formats, load, find, parse, decode }
