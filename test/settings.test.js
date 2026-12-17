const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createSettings, restoreBounds, stableBounds } = require('../settings')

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
