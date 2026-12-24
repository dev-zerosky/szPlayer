const fs = require('node:fs')
const { createHash } = require('node:crypto')
const path = require('node:path')
const { modes, sortModes } = require('./playlist')
const locales = require('./locales.json')

function playback(values, previous) {
  const result = { ...previous }
  if (sortModes.includes(values?.playlistSort)) result.playlistSort = values.playlistSort
  if (typeof values?.playlistDescending === 'boolean') result.playlistDescending = values.playlistDescending
  if (typeof values?.language === 'string' && Object.hasOwn(locales, values.language)) {
    result.language = values.language
  }
  if (Number.isInteger(values?.playlistWidth) && values.playlistWidth >= 210 && values.playlistWidth <= 600) {
    result.playlistWidth = values.playlistWidth
  }
  if (typeof values?.playlistMode === 'string' && Object.hasOwn(modes, values.playlistMode)) {
    result.playlistMode = values.playlistMode
  }
  if (Number.isFinite(values?.volume) && values.volume >= 0 && values.volume <= 100) {
    result.volume = Math.round(values.volume * 100) / 100
  }
  if (Number.isFinite(values?.speed) && values.speed >= 0.25 && values.speed <= 4) result.speed = values.speed
  for (const [key, min, max] of [['captionSize', 60, 200], ['captionBottom', 0, 40], ['captionEdge', 0, 4]]) {
    if (Number.isInteger(values?.[key]) && values[key] >= min && values[key] <= max) result[key] = values[key]
  }
  if (typeof values?.captionColor === 'string' && /^#[a-f0-9]{6}$/i.test(values.captionColor)) result.captionColor = values.captionColor
  if (['system-ui', 'serif', 'monospace'].includes(values?.captionFont)) result.captionFont = values.captionFont
  for (const key of ['recordRecent', 'repeatList', 'shuffle', 'preventSleep', 'muted', 'repeat', 'multipleWindows', 'resume', 'pinned', 'captions', 'thumbnails']) {
    if (typeof values?.[key] === 'boolean') result[key] = values[key]
  }
  return result
}

function restoreBounds(saved, screen) {
  const valid = n => Number.isInteger(n) && Math.abs(n) < 100000
  const positioned = valid(saved?.x) && valid(saved?.y)
  const area = positioned
    ? screen.getDisplayNearestPoint({ x: saved.x, y: saved.y }).workArea
    : screen.getPrimaryDisplay().workArea
  const width = Math.min(area.width, valid(saved?.width) && saved.width > 0 ? saved.width : 960)
  const height = Math.min(area.height, valid(saved?.height) && saved.height > 0 ? saved.height : 600)
  if (!positioned) return { width, height }
  return {
    width, height,
    x: Math.max(area.x, Math.min(saved.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(saved.y, area.y + area.height - height))
  }
}

function stableBounds(bounds, opened, initial) {
  const result = { ...bounds }
  for (const key of ['x', 'y', 'width', 'height']) {
    if (bounds[key] === opened[key] && initial[key] !== undefined) result[key] = initial[key]
  }
  return result
}

function defaultLanguage(locale) {
  const code = locale.split(/[-_]/)[0].toLowerCase()
  if (code === 'zh') return 'zh-Hans'
  return Object.hasOwn(locales, code) ? code : 'en'
}

function createSettings(directory, locale = 'en', legacyDirectory) {
  const file = path.join(directory, 'settings.json')
  let saved
  let imported = false
  try {
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT' || !legacyDirectory) throw error
      saved = JSON.parse(fs.readFileSync(path.join(legacyDirectory, 'settings.json'), 'utf8'))
      imported = true
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Cannot read settings:', error.message)
  }
  let options = playback(saved, { volume: 100, muted: false, repeat: false })
  if (!options.language) {
    options.language = defaultLanguage(locale)
  }
  let recent = options.recordRecent && Array.isArray(saved?.recent)
    ? saved.recent.filter(file => typeof file === 'string' && path.isAbsolute(file)).slice(0, 10) : []
  let bounds = saved?.window
  const positions = new Map(Object.entries(saved?.positions || {}).filter(([key, value]) =>
    /^[a-f0-9]{64}$/.test(key) && Number.isFinite(value) && value > 0).slice(-100))
  const keyFor = url => createHash('sha256').update(process.platform === 'win32' ? url.toLowerCase() : url).digest('hex')
  let timer

  function flush() {
    clearTimeout(timer)
    const temp = file + '.' + process.pid + '.tmp'
    try {
      fs.writeFileSync(temp, JSON.stringify({ ...options, recent, positions: Object.fromEntries(positions), window: bounds }, null, 2) + '\n')
      fs.renameSync(temp, file)
    } catch (error) {
      console.warn('Cannot save settings:', error.message)
    }
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(flush, 300)
  }

  if (imported) flush()
  return {
    get recent() { return [...recent] },
    record(file) {
      if (!options.recordRecent || !file) return
      recent = [file, ...recent.filter(item => item !== file)].slice(0, 10)
      schedule()
    },
    get bounds() { return bounds },
    get language() { return options.language },
    get multipleWindows() { return options.multipleWindows === true },
    get pinned() { return options.pinned === true },
    position(url) { return options.resume === false ? 0 : positions.get(keyFor(url)) || 0 },
    remember(url, seconds) {
      if (options.resume === false || !Number.isFinite(seconds)) return
      const key = keyFor(url)
      positions.delete(key)
      if (seconds > 0) positions.set(key, seconds)
      if (positions.size > 100) positions.delete(positions.keys().next().value)
      schedule()
    },
    clearPositions() {
      positions.clear()
      schedule()
    },
    initialize(legacyMode) {
      if (!options.playlistMode) {
        options = playback({ playlistMode: legacyMode }, { ...options, playlistMode: 'off' })
      }
      if (saved?.language !== options.language || saved?.playlistMode !== options.playlistMode) schedule()
      return { ...options, migrated: saved?.playlistMode === options.playlistMode }
    },
    update(values) {
      options = playback(values, options)
      if (!options.recordRecent || values?.clearRecent === true) recent = []
      schedule()
    },
    setBounds(value) {
      bounds = value
      schedule()
    },
    flush
  }
}

module.exports = { createSettings, restoreBounds, stableBounds }
