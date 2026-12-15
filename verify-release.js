const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const { version, name } = require('./package.json')

const dir = path.join(__dirname, 'dist', 'squirrel', version)
const archive = name + '-' + version + '-full.nupkg'
const manifest = fs.readFileSync(path.join(dir, 'RELEASES'), 'utf8').trim()
const data = fs.readFileSync(path.join(dir, archive))
const digest = createHash('sha1').update(data).digest('hex').toUpperCase()
assert.equal(manifest, [digest, archive, data.length].join(' '))
assert.ok(fs.statSync(path.join(dir, 'szPlayerSetup.exe')).size > 0)
console.log('Verified', version, archive)
