const { readdir } = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { extension } = require('./associations')

const modes = {
  off: '재생목록 만들지 않음',
  similar: '비슷한 파일만 재생목록에 자동 추가',
  folder: '폴더 내 모든 동영상 추가'
}
const order = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

function series(name) {
  const stem = path.parse(name).name.normalize('NFKC').toLowerCase()
    .replace(/[\s._-]+/g, ' ').trim()
  const episode = /(?:s\d+\s*e|(?:^| )(?:ep(?:isode)?|e|part|cd|제)\s*)\d+|(?:제\s*)?\d+\s*[회화편부]/i.exec(stem)
  if (episode) return stem.slice(0, episode.index).trim() || '#episodes'
  return stem.replace(/\s*[[(]?\d+[\])]?\s*$/, '').trim() || '#numbers'
}

async function listVideos(folder, current, mode) {
  if (mode !== 'similar' && mode !== 'folder') return []
  const key = series(current)
  const files = await readdir(folder, { withFileTypes: true })
  const names = files.filter(entry => entry.isFile() && extension(entry.name))
    .map(entry => entry.name)
    .filter(name => mode === 'folder' || series(name) === key)
  const selected = names.findIndex(name => name.toLowerCase() === current.toLowerCase())
  if (selected < 0) names.push(current)
  else names[selected] = current
  return names.sort(order.compare).map(name => ({
    name, url: pathToFileURL(path.join(folder, name)).href
  }))
}

module.exports = { modes, series, listVideos }
