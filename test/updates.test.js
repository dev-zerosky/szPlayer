const test = require('node:test')
const assert = require('node:assert/strict')
const velopack = require('velopack')

function setup(t, manager) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sources = []
  t.mock.method(velopack, 'UpdateManager', function (source) {
    sources.push(source.url)
    return manager
  })
  const modulePath = require.resolve('../updates')
  delete require.cache[modulePath]
  t.after(() => { delete require.cache[modulePath] })
  require('../updates')()
  return sources
}

const flush = () => new Promise(resolve => setImmediate(resolve))
const interval = 4 * 60 * 60 * 1000

test('Velopack waits 15 seconds, retries, then stops after downloading', async t => {
  const update = { TargetFullRelease: { Version: '0.1.14' } }
  let checks = 0
  const downloads = []
  const warnings = t.mock.method(console, 'warn', () => {})
  const sources = setup(t, {
    getUpdatePendingRestart: () => null,
    async checkForUpdatesAsync() {
      checks++
      if (checks === 1) throw new Error('offline')
      return checks === 2 ? null : update
    },
    async downloadUpdateAsync(value) { downloads.push(value) }
  })
  t.mock.timers.tick(14999)
  assert.equal(checks, 0)
  t.mock.timers.tick(1)
  await flush()
  assert.equal(checks, 1)
  assert.equal(warnings.mock.callCount(), 1)
  assert.equal(sources[0], 'https://github.com/dev-zerosky/szPlayer/releases/latest/download/')
  for (const expected of [2, 3, 3]) {
    t.mock.timers.tick(interval)
    await flush()
    assert.equal(checks, expected)
  }
  assert.deepEqual(downloads, [update])
})

test('Velopack leaves a pending update for the next launch', async t => {
  const check = t.mock.fn()
  const sources = setup(t, {
    getUpdatePendingRestart: () => ({ Version: '0.1.14' }),
    checkForUpdatesAsync: check
  })
  t.mock.timers.tick(15000)
  await flush()
  t.mock.timers.tick(interval)
  assert.equal(sources.length, 1)
  assert.equal(check.mock.callCount(), 0)
})
