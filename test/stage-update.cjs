const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const { HttpSource, UpdateManager } = require('velopack')
const { name, version } = require('../package.json')

// Only the pre-publication test needs a loopback feed. The installed app stays unchanged.
async function stage() {
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  const root = path.join(process.env.LOCALAPPDATA, name)
  const current = path.join(root, 'current')
  const feed = path.resolve(__dirname, '../dist/velopack', version)
  const archive = name + '-' + version + '-full.nupkg'
  const server = http.createServer((req, res) => {
    const file = req.url.split('?')[0].slice(1)
    if (!['releases.win.json', archive].includes(file)) return res.writeHead(404).end()
    const full = path.join(feed, file)
    res.setHeader('Content-Length', fs.statSync(full).size)
    fs.createReadStream(full).pipe(res)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  try {
    const source = new HttpSource('http://127.0.0.1:' + server.address().port + '/')
    const manager = new UpdateManager(source, {}, {
      RootAppDir: root, CurrentBinaryDir: current, ManifestPath: path.join(current, 'sq.version'),
      PackagesDir: path.join(root, 'packages'), UpdateExePath: path.join(root, 'Update.exe'),
      IsPortable: false
    })
    assert.equal(manager.getAppId(), name)
    assert.equal(manager.getCurrentVersion(), '0.1.14')
    const update = await manager.checkForUpdatesAsync()
    assert.equal(update?.TargetFullRelease.FileName, archive)
    await manager.downloadUpdateAsync(update)
    assert.equal(manager.getUpdatePendingRestart()?.Version, version)
    console.log('Verified pending update', version)
  } finally {
    server.close()
  }
}

stage().catch(error => { console.error(error.message); process.exitCode = 1 })
