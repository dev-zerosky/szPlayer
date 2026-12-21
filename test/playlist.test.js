const test = require('node:test')
const assert = require('node:assert/strict')
const { series, listVideos, parseSort, sortVideos } = require('../playlist')
const fs = require('node:fs/promises')
const path = require('node:path')

test('Explorer sort columns include direction and default to natural name order', () => {
  assert.deepEqual(parseSort('prop:-System.DateModified;System.ItemNameDisplay;'), { key: 'modified', descending: true })
  assert.deepEqual(parseSort('prop:System.DateCreated;'), { key: 'created', descending: false })
  assert.deepEqual(parseSort('prop:-System.Size;'), { key: 'size', descending: true })
  assert.deepEqual(parseSort('prop:System.Kind;'), { key: 'name', descending: false })
})

test('manual playlist ordering and unavailable Explorer fallback', async t => {
  const dir = await fs.mkdtemp(path.join(__dirname, 'sort-'))
  const files = ['clip2.mp4', 'clip10.mp4'].map(name => path.join(dir, name))
  t.after(async () => {
    for (const file of files) await fs.unlink(file)
    await fs.rmdir(dir)
  })
  await fs.writeFile(files[0], 'abc')
  await fs.writeFile(files[1], 'a')
  await fs.utimes(files[0], 100000, 100000)
  const reversed = [...files].reverse()
  assert.deepEqual(await sortVideos(reversed, 'explorer', true, null), files)
  assert.deepEqual(await sortVideos(files, 'name', true), reversed)
  assert.deepEqual(await sortVideos(files, 'size', false), reversed)
  assert.deepEqual(await sortVideos(files, 'modified', true), reversed)
})

test('series handles episodes, season labels and trailing numbers', () => {
  for (const [a, b] of [
    ['여행 2화.mp4', '여행 제10화.mkv'],
    ['Sky.S01E01.1080p.mp4', 'Sky S01E02 720p.webm'],
    ['Clip (1).mov', 'clip (10).mp4'],
    ['01.mp4', '10.mp4']
  ]) assert.equal(series(a), series(b))
  assert.notEqual(series('여행 2화.mp4'), series('다른 여행 2화.mp4'))
})

test('off mode never needs to read the folder', async () => {
  assert.deepEqual(await listVideos(null, 'clip.mp4', 'off'), [])
})
