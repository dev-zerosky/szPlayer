const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const startUpdates = require('../updates')

test('Squirrel first run, retries, and download completion', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const updater = new EventEmitter()
  let checks = 0
  let feed
  updater.setFeedURL = options => { feed = options.url }
  updater.checkForUpdates = () => { checks++ }
  startUpdates(updater, ['--squirrel-firstrun'])
  t.mock.timers.tick(14999)
  assert.equal(checks, 0)
  t.mock.timers.tick(1)
  assert.equal(checks, 1)
  assert.equal(feed, 'https://github.com/dev-zerosky/szPlayer/releases/latest/download/')
  for (const event of ['error', 'update-not-available']) {
    updater.emit(event)
    t.mock.timers.tick(14400000)
  }
  assert.equal(checks, 3)
  updater.emit('update-downloaded')
  t.mock.timers.tick(14400000)
  assert.equal(checks, 3)
})
