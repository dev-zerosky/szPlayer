const test = require('node:test')
const assert = require('node:assert/strict')
const { formats, extension, videoArgument } = require('../associations')

test('supported video types are unique', () => {
  assert.equal(formats.length, new Set(formats).size)
  for (const ext of ['.mp4', '.webm', '.mov', '.3gpp', '.mkv', '.ogv', '.m4v', '.qt', '.ts']) {
    const file = 'C:\\Movies\\video' + ext.toUpperCase()
    assert.equal(videoArgument([file]), file)
    assert.equal(extension(file), ext)
  }
})

test('Explorer can open UNC videos at startup and in a running player', () => {
  for (const file of ['\\\\nas\\Media Files\\영상 #1.MP4', '\\\\192.0.2.1\\share\\shows\\01.mkv']) {
    assert.equal(videoArgument(['--', file]), file)
    assert.equal(videoArgument(['--original-process-start-time=123', '--', file]), file)
    const { pathToFileURL, fileURLToPath } = require('node:url')
    const url = pathToFileURL(file, { windows: true })
    assert.equal(fileURLToPath(url, { windows: true }), file)
  }
  assert.equal(videoArgument(['\\\\nas\\share.mp4', '\\\\nas\\share\\notes.txt',
    '\\\\.\\device\\clip.mp4', 'relative.mp4', 'https://example.org/movie.mp4']), undefined)
})

test('local Windows video arguments', () => {
  const file = 'C:\\clips\\테스트 #1.MP4'
  assert.equal(videoArgument(['--', file]), file)
  assert.equal(extension(file), '.mp4')
  assert.equal(videoArgument(['https://example.com/a.mp4', 'C:\\a.mp4.exe']), undefined)
})
