const test = require('node:test')
const assert = require('node:assert/strict')
const { series, listVideos } = require('../playlist')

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
