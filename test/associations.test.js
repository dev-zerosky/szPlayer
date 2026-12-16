const test = require('node:test')
const assert = require('node:assert/strict')
const { formats, register, extension, videoArgument, playbackHandler, isDefault } = require('../associations')

test('registers each video type once without overwriting user choices', async () => {
  const writes = []
  await register('C:\\Program Files\\szPlayer.exe', async (...args) => writes.push(args))
  const entries = writes.filter(args => args[1].endsWith('\\FileAssociations'))
  assert.equal(entries.length, new Set(formats).size)
  assert.deepEqual(entries.map(args => args[3]).sort(), [...formats].sort())
  assert.ok(entries.every(args => args[5] === 'szPlayer.Video'))
  assert.ok(writes.every(args => !args[1].includes('UserChoice')))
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

test('the latest MP4 choice takes precedence over a different system default', async () => {
  const calls = []
  const actual = await isDefault('.mp4', async (_, key, flag, name) => {
    calls.push([key, flag, name])
    const value = key.endsWith('\\UserChoiceLatest\\ProgId') ? 'szPlayer.Video' : 'PotPlayer64.MP4'
    return { stdout: '    ProgId    REG_SZ    ' + value + '\r\n' }
  })
  assert.equal(actual, true)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].slice(1), ['/v', 'ProgId'])
})

test('older Windows choices and other players remain distinguishable', async () => {
  for (const [value, expected] of [['Applications\\szPlayer.exe', true], ['PotPlayer64.MP4', false]]) {
    assert.equal(await isDefault('.mp4', async (_, key) => {
      if (!key.endsWith('\\UserChoice')) throw Object.assign(new Error(), { code: 1 })
      return { stdout: 'ProgId REG_SZ ' + value }
    }), expected)
  }
})

test('unknown association does not prompt', async () => {
  let prompts = 0
  const play = playbackHandler({
    dialog: { showMessageBox: () => { prompts++; return { response: 1 } } }
  }, ext => isDefault(ext, async () => { throw new Error('timeout') }))
  await play({ isDestroyed: () => false }, '.mp4')
  assert.equal(prompts, 0)
})

test('local Windows video arguments', () => {
  const file = 'C:\\clips\\테스트 #1.MP4'
  assert.equal(videoArgument(['--', file]), file)
  assert.equal(extension(file), '.mp4')
  assert.equal(videoArgument(['https://example.com/a.mp4', 'C:\\a.mp4.exe']), undefined)
})

test('only prompts once per unassociated format and respects cancel', async () => {
  let dialogs = 0
  const urls = []
  const play = playbackHandler({
    dialog: { showMessageBox: async () => ({ response: ++dialogs === 1 ? 1 : 0 }) },
    shell: { openExternal: url => urls.push(url) }
  }, async ext => ext === '.mp4')
  const window = { isDestroyed: () => false }
  for (const ext of ['.mp4', '.txt', '.mkv', '.mkv']) await play(window, ext)
  assert.equal(dialogs, 1)
  assert.deepEqual(urls, [])
  await Promise.all([play(window, '.webm'), play(window, '.webm')])
  assert.equal(dialogs, 2)
  assert.deepEqual(urls, ['ms-settings:defaultapps?registeredAppUser=szPlayer'])
})
