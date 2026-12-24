const test = require('node:test')
const assert = require('node:assert/strict')
const manifest = require('../msix/manifest')
const { formats } = require('../associations')
const pkg = require('../package.json')

const identity = { name: 'Test.szPlayer', publisher: 'CN=Test', publisherDisplayName: 'A & B', displayName: pkg.productName }

test('Store package declares the player, four languages and every supported file type', () => {
  const xml = manifest(identity, pkg.version + '.0')
  assert.equal(pkg.productName, 'szVideoPlayer')
  assert.ok(xml.includes('<DisplayName>szVideoPlayer</DisplayName>'))
  assert.match(xml, /Executable="szVideoPlayer\.exe" EntryPoint="Windows.FullTrustApplication"/)
  assert.match(xml, /A &amp; B/)
  assert.equal(xml.match(/<Resource Language=/g).length, 4)
  assert.deepEqual([...xml.matchAll(/<uap:FileType>([^<]+)/g)].map(m => m[1]), formats)
  assert.ok(!pkg.build.files.includes('updates.js'))
})

test('rejects invalid Store versions and missing or malformed product identity', () => {
  for (const version of ['0.1.18.0', '1.0.0.1', '1.0.65536.0', '1.0.0']) {
    assert.throws(() => manifest(identity, version))
  }
  assert.throws(() => manifest({}, '1.0.0.0'))
  assert.throws(() => manifest({ ...identity, name: 'bad"name' }, '1.0.0.0'))
})

test('bundle members share identity, versions and file types across Windows architectures', () => {
  const version = pkg.version + '.0'
  const x64 = manifest(identity, version, 'x64')
  const arm64 = manifest(identity, version, 'arm64')
  assert.match(arm64, /ProcessorArchitecture="arm64"/)
  assert.equal(arm64.replace('ProcessorArchitecture="arm64"', 'ProcessorArchitecture="x64"'), x64)
  assert.throws(() => manifest(identity, version, 'ia32'))
})
