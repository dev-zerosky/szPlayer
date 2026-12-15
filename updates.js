module.exports = function startUpdates(updater, args) {
  const interval = 4 * 60 * 60 * 1000
  let timer
  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(check, delay)
  }
  function retry(error) {
    if (error) console.warn('Update check failed:', error.message)
    schedule(interval)
  }
  function check() {
    try {
      updater.setFeedURL({ url: 'https://github.com/dev-zerosky/szPlayer/releases/latest/download/' })
      updater.checkForUpdates()
    } catch (error) {
      retry(error)
    }
  }
  updater.on('error', retry)
  updater.on('update-not-available', () => retry())
  // Squirrel applies the downloaded version on the next launch.
  updater.on('update-downloaded', () => clearTimeout(timer))
  schedule(args.includes('--squirrel-firstrun') ? 15000 : 1000)
}
