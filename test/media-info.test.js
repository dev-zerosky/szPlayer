const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { probe, describe } = require('../media-info')
const openWith = require('../open-with')

function avi() {
  function chunk(tag, ...parts) {
    const body = Buffer.concat(parts.map(part => Buffer.from(part)))
    const size = Buffer.alloc(4)
    size.writeUInt32LE(body.length)
    return Buffer.concat([Buffer.from(tag), size, body])
  }
  const header = Buffer.alloc(56)
  header.writeUInt32LE(40000)
  header.writeUInt32LE(1, 16)
  header.writeUInt32LE(1, 24)
  header.writeUInt32LE(320, 32)
  header.writeUInt32LE(240, 36)
  const stream = Buffer.alloc(56)
  stream.write('vidsXVID')
  stream.writeUInt32LE(1, 20)
  stream.writeUInt32LE(25, 24)
  stream.writeUInt32LE(1, 32)
  const bitmap = Buffer.alloc(40)
  bitmap.writeUInt32LE(40)
  bitmap.writeUInt32LE(320, 4)
  bitmap.writeUInt32LE(240, 8)
  bitmap.writeUInt16LE(1, 12)
  bitmap.writeUInt16LE(24, 14)
  bitmap.write('XVID', 16)
  const track = chunk('LIST', 'strl', chunk('strh', stream), chunk('strf', bitmap))
  return chunk('RIFF', 'AVI ', chunk('LIST', 'hdrl', chunk('avih', header), track),
    chunk('LIST', 'movi', chunk('00dc', Buffer.alloc(32))))
}

test('detects AVI/Xvid from headers, distinguishes missing and empty files', async t => {
  const dir = await fs.mkdtemp(path.join(__dirname, 'media-check-'))
  const file = path.join(dir, 'sample.avi')
  t.after(async () => { await fs.unlink(file); await fs.rmdir(dir) })
  assert.equal((await probe(file)).issue, 'missingFile')
  await fs.writeFile(file, '')
  assert.equal((await probe(file)).issue, 'emptyFile')
  await fs.writeFile(file, avi())
  const info = await probe(file)
  assert.equal(info.container, 'AVI')
  assert.match(info.video, /XVID/i)
})

test('shows codec IDs and strips misleading direction controls', () => {
  assert.deepEqual(describe([{ '@type': 'Audio', Format: 'AAC\u202e', CodecID: 'A_AAC' }]),
    { container: '', audio: 'AAC (A_AAC)', video: '' })
})

test('external player rejects unsafe paths without opening an application', async () => {
  for (const file of ['relative.avi', __filename, 'https://example.org/test.avi', null]) {
    assert.equal(await openWith(null, file), false)
  }
})
