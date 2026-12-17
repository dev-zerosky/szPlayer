const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, decode } = require('../subtitles')

test('SRT and WebVTT cues are timed and rendered as plain text', () => {
  assert.deepEqual(parse('1\r\n00:01:02,500 --> 00:01:04,000\r\n<b>안녕</b>\r\n두 줄'), [
    { start: 62.5, end: 64, text: '안녕\n두 줄' }
  ])
  assert.deepEqual(parse('WEBVTT\n\ncue\n00:03.200 --> 00:04.100 align:start\nA &amp; B'), [
    { start: 3.2, end: 4.1, text: 'A & B' }
  ])
  assert.deepEqual(parse('00:04.000 --> 00:01.000\ninvalid'), [])
})

test('SAMI uses millisecond sync markers and blank cues to end captions', () => {
  assert.deepEqual(parse('<SAMI><SYNC Start=120><P>hello<br>world<SYNC Start="2300"><P>&nbsp;</SAMI>'), [
    { start: 0.12, end: 2.3, text: 'hello\nworld' }
  ])
  assert.equal(decode(Buffer.from([0xbe, 0xc8, 0xb3, 0xe7])), '안녕')
})

test('unterminated tags do not swallow later SAMI markers or rescan the input', () => {
  const malformed = '<sync start=1 '.repeat(100000)
  assert.deepEqual(parse(malformed + '<sync start=200>hello'), [
    { start: 0.2, end: 5.2, text: 'hello' }
  ])
  assert.throws(() => parse('00:01.000 --> 00:02.000\n' + '<'.repeat(1000000)), /cue too long/)
})

test('oversized subtitle tracks are rejected before IPC', () => {
  assert.throws(() => parse('00:01.000 --> 00:02.000\nx\n\n'.repeat(100001)), /Too many/)
})

test('subtitle loader checks byte limit and reads normal files', async t => {
  const fs = require('node:fs/promises')
  const path = require('node:path')
  const dir = await fs.mkdtemp(path.join(__dirname, 'subtitle-check-'))
  const file = path.join(dir, 'sample.srt')
  t.after(async () => { await fs.unlink(file); await fs.rmdir(dir) })
  await fs.writeFile(file, '00:01.000 --> 00:02.000\nHello')
  const { load } = require('../subtitles')
  assert.equal((await load(file)).cues[0].text, 'Hello')
  await fs.truncate(file, 5 * 1024 * 1024 + 1)
  await assert.rejects(load(file), /Invalid subtitle/)
})
