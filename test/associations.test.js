const test = require('node:test')
const assert = require('node:assert/strict')
const { extension, videoArgument, playbackHandler } = require('../associations')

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
