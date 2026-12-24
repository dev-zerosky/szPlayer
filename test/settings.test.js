const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createSettings, restoreBounds, stableBounds } = require('../settings')

test('szVideoPlayer imports legacy settings only when its own settings are missing', t => {
  const dirs = ['szPlayer-', 'szVideoPlayer-'].map(prefix => fs.mkdtempSync(path.join(__dirname, prefix)))
  t.after(() => {
    for (const dir of dirs) {
      fs.rmSync(path.join(dir, 'settings.json'), { force: true })
      fs.rmdirSync(dir)
    }
  })
  const [legacy, current] = dirs
  const old = createSettings(legacy, 'ko')
  old.update({ volume: 42 })
  old.remember('sample.webm', 18)
  old.flush()
  const migrated = createSettings(current, 'en', legacy)
  assert.equal(migrated.language, 'ko')
  assert.equal(migrated.position('sample.webm'), 18)
  assert.equal(createSettings(current).position('sample.webm'), 18)
  migrated.update({ language: 'ja' })
  migrated.flush()
  assert.equal(createSettings(current, 'en', legacy).language, 'ja')
  assert.equal(createSettings(legacy).language, 'ko')
})

test('migrate playlist preference once and restore settings', t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'settings-'))
  t.after(() => {
    fs.unlinkSync(path.join(dir, 'settings.json'))
    fs.rmdirSync(dir)
  })
  const store = createSettings(dir, 'ko-KR')
  assert.equal(store.multipleWindows, false)
  store.update({ multipleWindows: true })
  store.update({ multipleWindows: 'false' })
  assert.equal(store.language, 'ko')
  store.update({ language: 'en' })
  store.update({ language: 'invalid' })
  assert.equal(store.initialize('similar').playlistMode, 'similar')
  store.update({ playlistMode: 'folder', volume: 0, muted: true, repeat: true })
  store.update({ volume: -1, playlistMode: 'invalid', muted: 'false' })
  const bounds = { x: -720, y: 0, width: 720, height: 450, maximized: true }
  store.setBounds(bounds)
  store.flush()
  const restored = createSettings(dir, 'ja-JP')
  assert.equal(restored.multipleWindows, true)
  assert.equal(restored.language, 'en')
  assert.deepEqual(restored.initialize('off'), {
    language: 'en',
    multipleWindows: true,
    playlistMode: 'folder', volume: 0, muted: true, repeat: true, migrated: true
  })
  assert.deepEqual(restored.bounds, bounds)
})

test('initialize from system language and keep the first choice across restarts', t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'language-'))
  const file = path.join(dir, 'settings.json')
  t.after(() => {
    fs.rmSync(file, { force: true })
    fs.rmdirSync(dir)
  })
  for (const [locale, expected] of [
    ['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'ja'], ['zh-CN', 'zh-Hans'],
    ['zh-Hant-TW', 'zh-Hans'], ['fr-FR', 'en']
  ]) {
    assert.equal(createSettings(dir, locale).language, expected)
  }
  fs.writeFileSync(file, JSON.stringify({ playlistMode: 'folder', volume: 30 }))
  const store = createSettings(dir, 'ja-JP')
  assert.equal(store.initialize().language, 'ja')
  store.flush()
  const restored = createSettings(dir, 'ko-KR').initialize()
  assert.equal(restored.language, 'ja')
  assert.equal(restored.volume, 30)
})

test('all menu translations have matching keys and nonempty values', () => {
  const locales = require('../locales.json')
  for (const locale of Object.values(locales)) {
    assert.deepEqual(Object.keys(locale).sort(), Object.keys(locales.ko).sort())
    assert.ok(Object.values(locale).every(value => typeof value === 'string' && value.trim()))
  }
})

test('preserve saved dimensions across display rounding and allow user resizing', () => {
  const initial = { x: 70, y: 90, width: 721, height: 451 }
  const opened = { ...initial, width: 727, height: 456 }
  assert.deepEqual(stableBounds(opened, opened, initial), initial)
  assert.deepEqual(stableBounds({ ...opened, width: 800, x: 120 }, opened, initial),
    { ...initial, width: 800, x: 120 })
})

test('bring a window on a disconnected monitor back to the visible work area', () => {
  const workArea = { x: 0, y: 0, width: 1280, height: 720 }
  const screen = { getDisplayNearestPoint: () => ({ workArea }) }
  assert.deepEqual(restoreBounds({ x: -2000, y: 850, width: 1600, height: 500 }, screen),
    { x: 0, y: 220, width: 1280, height: 500 })
})

test('resume keeps at most 100 hashed file positions and respects opt-out', t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'resume-'))
  const file = path.join(dir, 'settings.json')
  t.after(() => { fs.rmSync(file, { force: true }); fs.rmdirSync(dir) })
  const s = createSettings(dir)
  s.update({ speed: 1.5, pinned: true, captions: false, thumbnails: false })
  for (let i = 1; i <= 101; i++) s.remember('private-' + i, i)
  s.flush()
  assert.ok(!fs.readFileSync(file, 'utf8').includes('private-'))
  const other = createSettings(dir)
  assert.equal(other.position('private-1'), 0)
  assert.equal(other.position('private-2'), 2)
  assert.equal(other.initialize('off').speed, 1.5)
  assert.equal(other.initialize('off').thumbnails, false)
  assert.equal(other.pinned, true)
  other.update({ resume: false, speed: 9 })
  assert.equal(other.position('private-2'), 0)
  other.clearPositions()
  other.update({ resume: true })
  assert.equal(other.position('private-2'), 0)
  other.flush()
})

test('recent paths are opt-in, limited, deduplicated and cleared when disabled', t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'history-'))
  const file = path.join(dir, 'settings.json')
  t.after(() => { fs.rmSync(file, { force: true }); fs.rmdirSync(dir) })
  const store = createSettings(dir)
  const video = i => path.join(dir, i + '.mp4')
  store.record(video(0))
  assert.deepEqual(store.recent, [])
  store.update({ recordRecent: true })
  for (let i = 1; i <= 11; i++) store.record(video(i))
  store.record(video(5))
  store.flush()
  const saved = createSettings(dir)
  assert.equal(saved.recent.length, 10)
  assert.equal(saved.recent[0], video(5))
  assert.equal(new Set(saved.recent).size, 10)
  assert.ok(!saved.recent.includes(video(1)))
  saved.update({ clearRecent: true })
  assert.deepEqual(saved.recent, [])
  saved.record(video(2))
  saved.update({ recordRecent: false })
  saved.flush()
  assert.ok(!fs.readFileSync(file, 'utf8').includes('.mp4'))
})

test('subtitle style persists, timing is per video and invalid values are ignored', t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'style-'))
  t.after(() => { fs.rmSync(path.join(dir, 'settings.json'), { force: true }); fs.rmdirSync(dir) })
  const store = createSettings(dir)
  const prefs = { captionSize: 120, captionBottom: 10, captionColor: '#cdef01', captionEdge: 2,
    captionFont: 'serif', preventSleep: false, shuffle: true, repeatList: true }
  store.update(prefs)
  store.update({ captionSize: 500, captionBottom: -2, captionColor: 'invalid', captionEdge: 15,
    captionFont: 'unknown', delay: 3, preventSleep: 0 })
  store.flush()
  const restored = createSettings(dir)
  const values = restored.initialize('off')
  for (const [key, value] of Object.entries(prefs)) assert.equal(values[key], value)
  assert.equal(values.delay, undefined)
  restored.flush()
})
