const { UpdateManager, HttpSource } = require('velopack')

module.exports = function startUpdates() {
  const feed = 'https://github.com/dev-zerosky/szPlayer/releases/latest/download/'
  async function check() {
    try {
      const manager = new UpdateManager(new HttpSource(feed))
      if (manager.getUpdatePendingRestart()) return
      const update = await manager.checkForUpdatesAsync()
      if (update) {
        await manager.downloadUpdateAsync(update)
        // VelopackApp applies the package at the next startup.
        return
      }
    } catch (error) {
      console.warn('Update check failed:', error.message)
    }
    setTimeout(check, 4 * 60 * 60 * 1000).unref()
  }
  setTimeout(check, 15000).unref()
}
