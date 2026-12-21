const { readdir, stat } = require('node:fs/promises')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { extension } = require('./associations')

const modes = {
  off: '재생목록 만들지 않음',
  similar: '비슷한 파일만 재생목록에 자동 추가',
  folder: '폴더 내 모든 동영상 추가'
}
const order = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
const sortModes = ['explorer', 'name', 'modified', 'created', 'size']
const columns = new Map([
  ['itemnamedisplay', 'name'], ['filename', 'name'], ['datemodified', 'modified'],
  ['datecreated', 'created'], ['size', 'size']
])

function parseSort(value) {
  const match = /^prop:([+-]?)System\.(\w+)(?:;|$)/i.exec(value.trim())
  const key = match && columns.get(match[2].toLowerCase())
  return key ? { key, descending: match[1] === '-' } : { key: 'name', descending: false }
}

// Only return the sort property of the matching view. Never interpolate a path into script text.
const readView = `
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject Shell.Application
foreach ($view in $shell.Windows()) {
  try {
    if (!$view.LocationURL) { continue }
    $uri = [uri]$view.LocationURL
    if ($uri.IsFile -and $uri.LocalPath.TrimEnd(92) -eq $env:SZPLAYER_FOLDER.TrimEnd(92)) {
      $view.Document.SortColumns
      break
    }
  } catch { continue }
}`

async function explorerSort(folder) {
  if (process.platform !== 'win32' || !folder) return parseSort('')
  try {
    const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const { stdout } = await promisify(execFile)(exe, ['-NoProfile', '-NonInteractive', '-Command', readView],
      { windowsHide: true, timeout: 3000, maxBuffer: 4096, env: { ...process.env, SZPLAYER_FOLDER: folder } })
    return parseSort(stdout)
  } catch {
    return parseSort('')
  }
}

async function sortVideos(files, key, descending, folder) {
  if (files.length < 2) return files
  if (key === 'explorer') ({ key, descending } = await explorerSort(folder))
  const field = { modified: 'mtimeMs', created: 'birthtimeMs', size: 'size' }[key]
  const rows = files.map(file => ({ file, name: path.basename(file) }))
  if (field) {
    for (let i = 0; i < rows.length; i += 16) {
      await Promise.all(rows.slice(i, i + 16).map(async row => {
        try { row.value = (await stat(row.file))[field] } catch { /* Keep unavailable files last. */ }
      }))
    }
  }
  const sign = descending ? -1 : 1
  rows.sort((a, b) => {
    if (field && (a.value == null) !== (b.value == null)) return a.value == null ? 1 : -1
    if (field && a.value !== b.value) return sign * (a.value - b.value)
    return (field ? 1 : sign) * order.compare(a.name, b.name)
  })
  return rows.map(row => row.file)
}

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

module.exports = { modes, series, listVideos, sortModes, sortVideos, parseSort }
