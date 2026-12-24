const video = document.querySelector('video')
const lastFrame = document.querySelector('#last-frame')
let frameRequest
let frameTimer

function cancelFrameWait() {
  if (frameRequest != null) video.cancelVideoFrameCallback(frameRequest)
  frameRequest = null
  clearTimeout(frameTimer)
}

function releaseFrame() {
  cancelFrameWait()
  if (lastFrame.hidden) return
  lastFrame.hidden = true
  lastFrame.width = lastFrame.height = 0
}

function holdFrame() {
  cancelFrameWait()
  // Keep the original frame if another item is chosen while the next one loads.
  if (!lastFrame.hidden || video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth) return
  const scale = Math.min(1, video.clientWidth * devicePixelRatio / video.videoWidth,
    video.clientHeight * devicePixelRatio / video.videoHeight)
  lastFrame.width = Math.max(1, Math.round(video.videoWidth * scale))
  lastFrame.height = Math.max(1, Math.round(video.videoHeight * scale))
  lastFrame.getContext('2d').drawImage(video, 0, 0, lastFrame.width, lastFrame.height)
  lastFrame.hidden = false
}

video.addEventListener('loadeddata', () => {
  if (lastFrame.hidden) return
  if (!video.videoWidth) return releaseFrame()
  // A paused video may already have submitted its only frame.
  frameTimer = setTimeout(releaseFrame, 500)
})
const formats = window.player.formats()

const appTitle = document.title
let fileName = ''
const panel = document.querySelector('#playlist')
const panelButton = document.querySelector('#playlist-button')
const divider = document.querySelector('#divider')
const mode = document.querySelector('#mode')
const tracks = document.querySelector('#tracks')
const count = document.querySelector('#count')
let items = []
let current = -1
let shuffled = []
function resetShuffle() {
  shuffled = []
  if (!settings.shuffle) return
  shuffled = items.filter(item => item !== items[current])
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const swap = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = swap
  }
  if (items[current]) shuffled.unshift(items[current])
}

function adjacent(step) {
  const order = settings.shuffle ? shuffled : items
  let index = current < 0 ? (settings.shuffle ? 0 : resumeIndex) + Math.min(0, step)
    : (settings.shuffle ? order.indexOf(items[current]) : current) + step
  if (settings.repeatList && order.length) index = (index + order.length) % order.length
  return settings.shuffle && order[index] ? items.indexOf(order[index]) : index
}
let resumeIndex = 0
let revision = 0
let listReady
let idleTimer
let controls
const settings = window.player.loadSettings(localStorage.getItem('playlist-mode'))
let playlistSort = settings.playlistSort || 'explorer'
let playlistDescending = settings.playlistDescending === true
let sortRequest = 0
const locales = settings.locales
const fullBar = document.querySelector('#title-bar')
const fullTitle = fullBar.querySelector('span')
const helpWindow = document.querySelector('#help-window')
const minimizeWindow = document.querySelector('#minimize-window')
const restoreWindow = document.querySelector('#restore-window')
const closeWindow = document.querySelector('#close-window')
fullTitle.textContent = settings.title
window.player.onTitle(title => { fullTitle.textContent = title })
helpWindow.onclick = showHelp
minimizeWindow.onclick = () => window.player.minimize()
restoreWindow.onclick = () => document.fullscreenElement ? document.exitFullscreen() : window.player.toggleMaximize()
closeWindow.onclick = () => window.player.closeWindow()

function hideFullBar() {
  if (fullBar.matches(':popover-open')) fullBar.hidePopover()
}
let maximized = settings.maximized
function updateWindowButton() {
  const fullscreen = Boolean(document.fullscreenElement)
  restoreWindow.title = fullscreen ? t.exitFullscreen + ' (Enter)' : maximized ? t.restore : t.maximize
  restoreWindow.querySelector('path').setAttribute('d', fullscreen
    ? 'M4.5 4.5h-4m4 0v-4m5 4h4m-4 0v-4m-5 9h-4m4 0v4m5-4h4m-4 0v4'
    : maximized ? 'M1.5 4.5h8v8h-8zM4.5 4.5v-3h8v8h-3' : 'M2 2h10v10H2z')
}
window.player.onMaximized(value => {
  maximized = value
  updateWindowButton()
})
document.addEventListener('fullscreenchange', () => {
  showControls()
  hideFullBar()
  fullBar.popover = document.fullscreenElement ? 'manual' : null
  updateWindowButton()
})
window.addEventListener('blur', hideFullBar)
document.documentElement.addEventListener('pointerleave', hideFullBar)
window.addEventListener('pointermove', event => {
  if (!fullBar.popover || event.pointerType !== 'mouse') return
  if (fullBar.matches(':popover-open')) {
    if (event.clientY >= fullBar.offsetHeight) hideFullBar()
  } else if (event.clientY <= 5 && !event.buttons && !document.querySelector('dialog[open], .context-menu:popover-open')) {
    fullBar.showPopover()
  }
})
let multipleWindows = settings.multipleWindows === true
window.player.onWindowMode(enabled => {
  multipleWindows = enabled
  playerMenu.close()
})
let language, t
function applyLanguage(code) {
  language = code
  t = locales[code]
  document.documentElement.lang = language
  helpWindow.title = t.help + ' (F1)'
  helpWindow.setAttribute('aria-label', t.help)
  minimizeWindow.title = t.minimize
  updateWindowButton()
  closeWindow.title = t.closeWindow
  video.setAttribute('aria-label', t.player)
  video.parentElement.dataset.dropLabel = t.drop
  panel.dataset.dropLabel = t.add
  panel.setAttribute('aria-label', t.playlist)
  panel.querySelector('strong').textContent = t.playlist
  panelButton.setAttribute('aria-label', t.playlist)
  panelButton.title = t.playlist + ' (Ctrl+P)'
  divider.title = t.divider
  document.querySelector('#close-playlist').setAttribute('aria-label', t.closeList)
  mode.setAttribute('aria-label', t.mode)
  for (const option of mode.options) option.text = t[option.value]
  const note = tracks.querySelector('p')
  if (note) note.textContent = t[note.dataset.message]
  highlight(false)
  controls?.refresh()
}
applyLanguage(settings.language)
if (settings.migrated) localStorage.removeItem('playlist-mode')
mode.value = settings.playlistMode
video.volume = settings.volume / 100
video.muted = settings.muted
video.loop = settings.repeat && !settings.repeatList
if (settings.playlistWidth) panel.style.setProperty('--panel-width', settings.playlistWidth + 'px')
video.addEventListener('volumechange', () => {
  window.player.saveSettings({ volume: video.volume * 100, muted: video.muted })
})

function showControls() {
  clearTimeout(idleTimer)
  document.body.classList.remove('idle')
  if (!video.paused) idleTimer = setTimeout(() => document.body.classList.add('idle'), 2500)
}

window.addEventListener('pointermove', showControls)
window.addEventListener('pointerdown', showControls)
video.addEventListener('pause', showControls)
video.addEventListener('playing', showControls)

function highlight(scroll = true) {
  controls?.refresh()
  count.textContent = current >= 0 ? (current + 1) + ' / ' + items.length : items.length ? items.length + (language === 'ko' ? '개' : '') : ''
  tracks.querySelector('[aria-current]')?.removeAttribute('aria-current')
  const row = tracks.children[current]
  if (row) {
    row.setAttribute('aria-current', 'true')
    if (scroll && !panel.hidden) row.scrollIntoView({ block: 'nearest' })
  }
}

function selectTrack(index) {
  if (!items[index]) return
  current = index
  if (tracks.contains(document.activeElement)) tracks.children[index].focus({ preventScroll: true })
  highlight()
  playFile(items[index], items[index].url, true)
}

function nextIndex() {
  return adjacent(1)
}

function previousIndex() {
  return adjacent(-1)
}

function removeTrack(item) {
  const index = items.indexOf(item)
  if (index < 0) return
  // Keep the media source intact, including when its own row is removed.
  if (index === current) {
    resumeIndex = index
    current = -1
  } else if (index < current) {
    current--
  } else if (current < 0 && index < resumeIndex) {
    resumeIndex--
  }
  items.splice(index, 1)
  if (!items.length) return clearList('empty')
  renderList(false)
  tracks.children[Math.min(index, items.length - 1)].focus()
}

tracks.addEventListener('keydown', event => {
  if (event.key !== 'Delete' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
  const row = event.target.closest('button')
  if (!row || panel.hidden || reorder || event.repeat) return
  event.preventDefault()
  removeTrack(items[Number(row.dataset.number) - 1])
})

function clearList(text) {
  cancelReorder()
  items = []
  shuffled = []
  current = -1
  resumeIndex = 0
  controls?.refresh()
  count.textContent = ''
  tracks.dataset.empty = ''
  const note = document.createElement('p')
  note.dataset.message = text
  note.textContent = t[text]
  tracks.replaceChildren(note)
}

function renderList(scroll = true) {
  cancelReorder()
  resetShuffle()
  const rows = document.createDocumentFragment()
  items.forEach(({ name }, index) => {
    const row = document.createElement('button')
    row.dataset.number = index + 1
    row.title = name
    const label = document.createElement('span')
    label.textContent = name
    row.append(label)
    row.addEventListener('click', () => selectTrack(index))
    rows.append(row)
  })
  tracks.replaceChildren(rows)
  updateRows()
  highlight(scroll)
}

let reorder
let scrollFrame
let draggedRow

function cancelReorder() {
  if (!reorder) return
  const { row, marker, id } = reorder
  reorder = null
  cancelAnimationFrame(scrollFrame)
  row.classList.remove('moving')
  marker?.removeAttribute('data-insert')
  if (row.hasPointerCapture(id)) row.releasePointerCapture(id)
}

function markPosition() {
  const { x, y } = reorder
  const bounds = tracks.getBoundingClientRect()
  const inside = x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom
  const target = inside && document.elementFromPoint(x, y)?.closest('#tracks button')
  const row = target || (inside && tracks.lastElementChild)
  reorder.marker?.removeAttribute('data-insert')
  reorder.marker = null
  reorder.slot = null
  if (!row) return
  const rect = row.getBoundingClientRect()
  const after = y >= rect.top + rect.height / 2
  reorder.slot = Number(row.dataset.number) - (after ? 0 : 1)
  reorder.marker = row
  row.dataset.insert = after ? 'after' : 'before'
  const speed = y < bounds.top + 26 ? -8 : y > bounds.bottom - 26 ? 8 : 0
  if (speed && tracks.scrollHeight > tracks.clientHeight) {
    scrollFrame = requestAnimationFrame(() => {
      const previous = tracks.scrollTop
      tracks.scrollTop += speed
      if (tracks.scrollTop !== previous) markPosition()
    })
  }
}

tracks.addEventListener('pointerdown', event => {
  draggedRow = null
  const row = event.target.closest('button')
  if (!row || event.button !== 0 || !event.isPrimary || items.length < 2) return
  reorder = { row, id: event.pointerId, x: event.clientX, y: event.clientY, active: false }
  row.setPointerCapture(event.pointerId)
})

tracks.addEventListener('pointermove', event => {
  if (!reorder || event.pointerId !== reorder.id) return
  if (!reorder.active) {
    if (Math.hypot(event.clientX - reorder.x, event.clientY - reorder.y) < 5) return
    reorder.active = true
    draggedRow = reorder.row
    reorder.row.classList.add('moving')
  }
  reorder.x = event.clientX
  reorder.y = event.clientY
  cancelAnimationFrame(scrollFrame)
  markPosition()
})

tracks.addEventListener('pointerup', event => {
  if (!reorder || event.pointerId !== reorder.id) return
  const { active, row, slot } = reorder
  cancelReorder()
  if (!active) return
  const from = Number(row.dataset.number) - 1
  if (slot == null || slot === from || slot === from + 1) return
  const playing = items[current]
  const [moved] = items.splice(from, 1)
  items.splice(slot > from ? slot - 1 : slot, 0, moved)
  current = items.indexOf(playing)
  renderList(false)
})
tracks.addEventListener('click', event => {
  if (event.detail && draggedRow?.contains(event.target)) event.stopPropagation()
  draggedRow = null
}, true)
tracks.addEventListener('lostpointercapture', cancelReorder)
tracks.addEventListener('pointercancel', cancelReorder)
window.addEventListener('blur', cancelReorder)

function rebuildList() {
  listReady = loadList()
}

async function loadList() {
  const token = ++revision
  if (mode.value === 'off' || !fileName || video.src.startsWith('blob:')) {
    return clearList('empty')
  }
  clearList('loading')
  try {
    const result = await window.player.playlist(fileName, mode.value, video.src)
    if (token !== revision) return
    if (!result.length) return clearList('none')
    items = result
    current = items.findIndex(item => item.name === fileName)
    renderList()
    await sortList()
    if (token !== revision) return
    if (video.ended && !video.loop) selectTrack(nextIndex())
  } catch {
    if (token === revision) clearList('failed')
  }
}

async function sortList() {
  const request = ++sortRequest
  if (items.length < 2) return
  const snapshot = items.slice()
  const urls = snapshot.map(item => item.url)
  const sorted = await window.player.sortPlaylist(urls, playlistSort, playlistDescending, video.src)
  if (request !== sortRequest || sorted.length !== items.length || reorder ||
      snapshot.length !== items.length || snapshot.some((item, i) => items[i] !== item)) return
  const active = items[current]
  const next = items[resumeIndex]
  const rows = new Map(items.map(item => [item.url, item]))
  items = sorted.map(url => rows.get(url))
  current = items.indexOf(active)
  if (current < 0 && next) resumeIndex = items.indexOf(next)
  renderList()
}

function sortMenu() {
  const fields = { explorer: t.sortExplorer, name: t.sortName, modified: t.sortModified,
    created: t.sortCreated, size: t.sortSize }
  return [
    ...Object.entries(fields).map(([key, label]) => ({
      label, command: 'sort-' + key, checked: playlistSort === key, radio: true
    })),
    ...['ascending', 'descending'].map(direction => ({
      label: t[direction], command: 'sort-' + direction, radio: true,
      disabled: playlistSort === 'explorer',
      checked: playlistSort !== 'explorer' && playlistDescending === (direction === 'descending')
    }))
  ]
}

function changeMode(value) {
  mode.value = value
  window.player.saveSettings({ playlistMode: value })
  if (video.src) controls.notice('modeSaved')
}

mode.addEventListener('change', () => changeMode(mode.value))
function togglePlaylist() {
  cancelReorder()
  panel.hidden = !panel.hidden
  panelButton.setAttribute('aria-expanded', String(!panel.hidden))
  if (!panel.hidden) highlight()
  showControls()
}

panelButton.addEventListener('click', togglePlaylist)
document.querySelector('#close-playlist').addEventListener('click', togglePlaylist)
divider.addEventListener('pointerdown', event => {
  if (event.button !== 0) return
  event.preventDefault()
  divider.setPointerCapture(event.pointerId)
})
divider.addEventListener('pointermove', event => {
  if (!divider.hasPointerCapture(event.pointerId)) return
  const width = Math.max(210, Math.min(600, innerWidth * 0.45, innerWidth - event.clientX))
  panel.style.setProperty('--panel-width', Math.round(width) + 'px')
})
divider.addEventListener('lostpointercapture', () => {
  window.player.saveSettings({ playlistWidth: panel.offsetWidth })
})
video.addEventListener('ended', () => {
  if (!controls.repeatEnd() && !video.loop) selectTrack(nextIndex())
})
rebuildList()

const videoScales = [0.5, 1, 2]
const mod = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+'
const helpDialog = document.querySelector('#help')
const failure = document.querySelector('#failure')
const external = document.querySelector('#external')
let diagnosis

function clearFailure() {
  diagnosis = null
  failure.close()
}

function showFailure() {
  const { info, code, silentVideo } = diagnosis
  const reason = info?.issue || (code === 2 ? 'networkError' : code === 3 ? 'decodeError'
    : silentVideo ? 'noPicture' : /MPEG-4 Visual|XVID|DIVX|DX50/i.test(info?.video || '') ? 'legacyVideo' : 'codec')
  failure.querySelector('h1').textContent = t.playbackIssue
  failure.querySelector('bdi').textContent = fileName
  failure.querySelector('#failure-reason').textContent = t[reason]
  const list = failure.querySelector('dl')
  list.replaceChildren()
  for (const key of ['container', 'video', 'audio']) {
    const term = document.createElement('dt')
    const value = document.createElement('dd')
    term.textContent = t[key]
    value.textContent = info ? info[key] || t.unknownCodec : '…'
    list.append(term, value)
  }
  failure.querySelector('form button').textContent = t.close
  external.textContent = t.externalPlayer
  external.disabled = !info
  external.hidden = !!info && !info.external
  failure.querySelector('#failure-note').textContent = !info ? t.inspecting : info.external ? t.pickPlayer : ''
  if (!failure.open) failure.showModal()
}

async function diagnose(code, silentVideo = false) {
  const url = video.src
  if (!url || code === 1 || (diagnosis && !diagnosis.silentVideo)) return
  const pending = diagnosis = { url, code, silentVideo }
  if (!silentVideo) showFailure()
  const info = await window.player.mediaInfo(url).catch(() => ({}))
  if (pending !== diagnosis || video.src !== url) return
  pending.info = info
  if (silentVideo) {
    if (!info.video || video.videoWidth) return clearFailure()
    video.pause()
  }
  if (silentVideo || failure.open) showFailure()
}

external.onclick = async () => {
  const target = diagnosis
  if (!target?.info?.external || video.src !== target.url) return
  external.disabled = true
  const accepted = await window.player.openWith(target.url).catch(() => false)
  if (target !== diagnosis) return
  external.disabled = false
  if (!accepted) failure.querySelector('#failure-note').textContent = t.externalError
}
const helpContent = document.querySelector('#help-content')
const licensePanel = document.querySelector('#licenses')
const licenseToggle = document.querySelector('#license-toggle')
const licensePicker = document.querySelector('#license-picker')
const licenseText = document.querySelector('#license-text')
let notices = []
let licenseRequest = 0

function showNotice() {
  licenseText.textContent = notices[licensePicker.selectedIndex]?.text || t.licenseError
  licenseText.scrollTop = 0
}

function helpPage(licenses) {
  document.querySelector('#help-title').textContent = settings.title + ' · ' + (licenses ? t.licenses : t.help)
  licenseToggle.textContent = licenses ? '← ' + t.backHelp : t.licenses
  helpContent.hidden = licenses
  licensePanel.hidden = !licenses
  licenseRequest++
  notices = []
  licensePicker.replaceChildren()
  licenseText.textContent = ''
}

licenseToggle.onclick = async () => {
  helpPage(licensePanel.hidden)
  if (licensePanel.hidden) return
  const request = licenseRequest
  licensePicker.setAttribute('aria-label', t.component)
  licensePicker.disabled = true
  licenseText.textContent = t.loadingLicense
  try {
    const entries = await window.player.licenses()
    if (request !== licenseRequest) return
    notices = entries
    for (const entry of entries) licensePicker.add(new Option(entry.name + ' · ' + entry.license))
    licensePicker.add(new Option(t.credits + '…', 'credits'))
    licensePicker.disabled = false
    showNotice()
  } catch {
    if (request === licenseRequest) licenseText.textContent = t.licenseError
  }
}

licensePicker.onchange = async () => {
  if (licensePicker.value !== 'credits') return showNotice()
  const request = licenseRequest
  licensePicker.disabled = true
  licenseText.textContent = t.loadingLicense
  try {
    const html = await window.player.chromiumNotices()
    if (request !== licenseRequest) return
    // Only copy notice text, never insert the supplied markup into the player.
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const group = document.createElement('optgroup')
    group.label = t.credits
    const start = notices.length
    for (const product of doc.querySelectorAll('.product')) {
      const name = product.querySelector('.title')?.textContent.trim()
      const text = product.querySelector('.license')?.textContent.trim()
      if (!name || !text) continue
      notices.push({ name, text })
      group.append(new Option(name))
    }
    if (notices.length === start) throw new Error('No credits')
    licensePicker.remove(start)
    licensePicker.append(group)
    licensePicker.selectedIndex = start
    showNotice()
  } catch {
    if (request === licenseRequest) licenseText.textContent = t.licenseError
  } finally {
    if (request === licenseRequest) licensePicker.disabled = false
  }
}
helpDialog.addEventListener('close', () => helpPage(false))

function showHelp() {
  hideFullBar()
  helpPage(false)
  helpDialog.querySelector('button').setAttribute('aria-label', t.close)
  helpContent.replaceChildren()
  function append(tag, text) {
    const element = document.createElement(tag)
    element.textContent = text
    helpContent.append(element)
    return element
  }
  function shortcut(label, keys) {
    const row = append('div', label)
    const key = document.createElement('kbd')
    key.textContent = keys
    row.append(key)
  }
  append('h2', t.playback)
  append('p', t.helpOpen)
  shortcut(t.preferences, mod + ',')
  append('p', t.helpMore)
  shortcut(t.open + ' / ' + t.close, mod + 'O / ' + mod + 'W')
  shortcut(t.toggle, 'Space')
  shortcut(t.repeatOne, mod + 'L')
  shortcut(t.seek5, '← / →')
  shortcut(t.seek30, mod + '← / ' + mod + '→')
  shortcut(t.volume + ' / ' + t.mute, t.wheel + ' / M')
  shortcut(t.speed, '[ / ]')
  shortcut(t.resetSpeed, t.backslash)
  shortcut(t.capture, 'C')
  shortcut(t.markA + ' / ' + t.markB + ' / ' + t.resetAB, 'A / B / R')
  shortcut(t.pinned, 'T')
  shortcut(t.subOpen + ' / ' + t.subShow, mod + 'U / S')
  append('p', t.helpExtra)
  append('p', t.helpPreview)
  append('p', t.helpFailure)
  append('h2', t.size)
  shortcut(t.videoSize + ' ' + videoScales.map(n => n * 100 + '%').join(' / '), '1 / 2 / 3')
  shortcut(t.maximize, '4')
  shortcut(t.fullscreen, 'Enter / ' + t.doubleClick)
  append('h2', t.playlist)
  shortcut(t.showList, mod + 'P')
  shortcut(t.previous + ' / ' + t.next, 'PgUp / PgDn')
  shortcut(t.remove, 'Delete')
  for (const text of [t.helpList, t.helpSort, t.helpEdit, t.helpNext]) append('p', text)
  helpDialog.showModal()
  helpContent.scrollTop = 0
}

async function resizePlayer(key) {
  const scale = videoScales[key - 1]
  if (scale && (!video.videoWidth || !video.videoHeight || video.error)) return
  if (document.fullscreenElement) await document.exitFullscreen()
  if (key === 4) return window.player.resizePlayer()
  const width = video.videoWidth * scale / devicePixelRatio
  const height = video.videoHeight * scale / devicePixelRatio
  // The split view limits the playlist to 45% of the total width.
  let extra = 0
  if (!panel.hidden) {
    if (!panel.style.getPropertyValue('--panel-width')) {
      panel.style.setProperty('--panel-width', Math.max(210, panel.offsetWidth) + 'px')
    }
    extra = Math.min(parseFloat(panel.style.getPropertyValue('--panel-width')), width * 45 / 55)
  }
  const titleHeight = parseFloat(getComputedStyle(fullBar).height)
  window.player.resizePlayer(Math.max(1, Math.round(width + extra)), Math.max(1, Math.round(height)) + titleHeight)
}

window.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return
  if (event.target.id === 'filter') {
    if (event.key === 'Escape') event.target.blur()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.code === 'Comma') {
    event.preventDefault()
    return runCommand('preferences')
  }
  if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault()
    return
  }
  if (event.code === 'Space' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault()
    if (!event.repeat) runCommand('play-pause')
    return
  }
  if (controls.keydown(event)) return
  if (/^[1-4]$/.test(event.key) && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault()
    if (!event.repeat) runCommand('size-' + event.key)
    return
  }
  if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault()
    if (!event.repeat) runCommand('fullscreen')
    return
  }
  if (event.key === 'Escape' && reorder) cancelReorder()
  if (event.ctrlKey && event.shiftKey && event.code === 'KeyD') {
    event.preventDefault()
    if (!event.repeat) window.player.openDefaultApps()
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    if (event.altKey || event.metaKey || event.shiftKey || !Number.isFinite(video.duration)) return
    event.preventDefault()
    event.stopPropagation()
    const seconds = event.ctrlKey ? 30 : 5
    const target = video.currentTime + (event.key === 'ArrowLeft' ? -seconds : seconds)
    video.currentTime = Math.max(0, Math.min(video.duration, target))
    controls.seekNotice()
    return
  }

}, { capture: true })

window.addEventListener('contextmenu', async event => {
  event.preventDefault()
  if (document.querySelector('dialog[open]')) return
  playerMenu.close()
  const row = event.target.closest('#tracks button')
  if (row) {
    const item = items[Number(row.dataset.number) - 1]
    row.focus({ preventScroll: true })
    if (await window.player.showTrackMenu()) removeTrack(item)
    return
  }
  const hasVideo = Boolean(video.src && !video.error)
  const actions = controls.menu()
  const playLabel = !hasVideo ? t.startPlayback : video.ended ? t.replay : video.paused ? t.startPlayback : t.pausePlayback
  playerMenu.open(event, [
    { label: t.file, children: [
      { label: t.open, key: mod + 'O', command: 'open' },
      { label: t.recent, command: 'recent' },
      { label: t.close, key: mod + 'W', command: 'close', disabled: !video.src },
      null,
      { label: t.details, command: 'details', disabled: !hasVideo },
      ...(diagnosis && (!diagnosis.silentVideo || diagnosis.info) ? [{ label: t.playbackIssue, command: 'diagnosis' }] : []),
      null,
      { label: t.openOptions, children: [
        { label: t.multipleWindows, command: 'multiple-windows', checked: multipleWindows },
        { label: t.resume, command: 'resume', checked: controls.resumeEnabled() },
        { label: t.clearPositions, command: 'clearPositions' }
      ] }
    ] },
    { label: t.playback, children: [
      { label: playLabel, key: 'Space', command: 'play-pause', disabled: !hasVideo },
      null,
      { label: t.previous, key: 'PgUp', command: 'previous', disabled: previousIndex() < 0 },
      { label: t.next, key: 'PgDn', command: 'next', disabled: nextIndex() >= items.length },
      null,
      actions.speed,
      { label: t.loop, children: [
        { label: t.repeatOff, command: 'repeat-none', checked: !video.loop && !settings.repeatList, radio: true },
        { label: t.repeatOne, command: 'repeat-one', key: mod + 'L', checked: video.loop, radio: true },
        { label: t.repeatList, command: 'repeat-all', checked: !!settings.repeatList, radio: true }
      ] },
      { label: t.shuffle, command: 'shuffle', checked: !!settings.shuffle },
      actions.ab,
      null,
      { label: t.mute, key: 'M', command: 'mute', checked: video.muted },
      actions.thumbnails
    ] },
    { label: t.display, children: [
      { label: document.fullscreenElement ? t.exitFullscreen : t.fullscreen, key: 'Enter', command: 'fullscreen' },
      actions.pinned,
      null,
      { label: t.size, children: [
        ...videoScales.map((scale, index) => ({
          label: t.videoSize + ' ' + scale * 100 + '%', key: String(index + 1),
          command: 'size-' + (index + 1), disabled: !hasVideo || !video.videoWidth
        })),
        { label: t.maximize, key: '4', command: 'size-4' }
      ] },
      null,
      actions.capture
    ] },
    actions.subtitle,
    { label: t.playlist, children: [
      { label: panel.hidden ? t.openList : t.hideList, key: mod + 'P', command: 'playlist' },
      null,
      { label: t.mode, children: Array.from(mode.options, option => ({
        label: option.text, command: 'mode-' + option.value, checked: option.selected, radio: true
      })) },
      { label: t.sortBy, children: sortMenu() },
      null,
      { label: t.rebuildList, command: 'rebuild-list', disabled: !video.src.startsWith('file:') || mode.value === 'off' },
      { label: t.clearList, command: 'clear-list', disabled: !items.length }
    ] },
    null,
    { label: t.preferences, command: 'preferences', key: mod + ',' },
    { label: t.help, key: 'F1', command: 'help' }
  ], runCommand)
}, true)

function setRepeat(value) {
  video.loop = value === 'one'
  settings.repeatList = value === 'all'
  window.player.saveSettings({ repeat: video.loop, repeatList: settings.repeatList })
  controls.refresh()
}

window.player.onCommand(runCommand)
async function runCommand(name) {
  playerMenu.close()
  const support = document.querySelector('#support')
  if (support.open) {
    if (name === 'close') support.close()
    return
  }
  if (failure.open) {
    if (name === 'close') failure.close()
    if (name !== 'open') return
    failure.close()
  }
  if (name === 'diagnosis' && diagnosis) return showFailure()
  if (helpDialog.open) {
    if (name === 'close') helpDialog.close()
    if (name === 'previous' || name === 'next') {
      const pane = licensePanel.hidden ? helpContent : licenseText
      pane.scrollBy(0, (name === 'previous' ? -1 : 1) * pane.clientHeight * 0.9)
    }
    return
  }
  if (document.querySelector('#preferences').open) {
    if (name === 'close') document.querySelector('#preferences').close()
    return
  }
  if (extraCommand(name)) return
  if (name === 'help') return showHelp()
  if (controls.command(name)) return
  if (name === 'multiple-windows') return window.player.saveSettings({ multipleWindows: !multipleWindows })
  if (name.startsWith('repeat-')) return setRepeat(name.slice(7))
  if (name.startsWith('size-')) return resizePlayer(Number(name.slice(5)))
  if (name === 'fullscreen') {
    if (document.fullscreenElement) return document.exitFullscreen()
    return document.documentElement.requestFullscreen()
  }
  if (name === 'open') return window.player.chooseVideo()
  if (name === 'playlist') return togglePlaylist()
  if (name === 'previous') return selectTrack(previousIndex())
  if (name === 'next') return selectTrack(nextIndex())
  if (name.startsWith('mode-')) return changeMode(name.slice(5))
  if (name === 'rebuild-list') return rebuildList()
  if (name === 'clear-list') {
    revision++
    listReady = Promise.resolve()
    return clearList('empty')
  }
  if (name.startsWith('sort-')) {
    const value = name.slice(5)
    if (value === 'ascending' || value === 'descending') playlistDescending = value === 'descending'
    else playlistSort = value
    window.player.saveSettings({ playlistSort, playlistDescending })
    return sortList()
  }
  if (name === 'close' && video.src) {
    clearFailure()
    controls.reset()
    releaseFrame()
    video.pause()
    if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src)
    video.removeAttribute('src')
    video.load()
    fileName = ''
    rebuildList()
    document.title = appTitle
  } else if (name === 'loop') {
    setRepeat(video.loop ? 'none' : 'one')
    controls.loopNotice()
  } else if (name === 'play-pause' && video.src && !video.error) {
    if (!video.paused) return video.pause()
    try {
      await video.play()
    } catch (error) {
      if (error.name !== 'AbortError') controls.notice('error')
    }
  }
}

window.addEventListener('dragover', event => {
  event.preventDefault()
  if (!event.dataTransfer.types.includes('Files')) return
  event.dataTransfer.dropEffect = 'copy'
  document.body.dataset.drop = panel.contains(event.target) ? 'playlist' : 'video'
})

window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) delete document.body.dataset.drop
})

let pendingSubtitle
window.addEventListener('drop', async event => {
  event.preventDefault()
  delete document.body.dataset.drop
  if (helpDialog.open || failure.open) return
  const files = Array.from(event.dataTransfer.files)
  if (panel.contains(event.target)) {
    const token = revision
    const [dropped] = await Promise.all([window.player.playlistDrop(files), listReady])
    if (token !== revision) return
    if (!dropped.length) return controls.notice('dropVideo')
    const key = url => window.player.windows ? url.toLowerCase() : url
    const known = new Set(items.map(item => key(item.url)))
    const previous = items.length
    for (const item of dropped) {
      if (known.has(key(item.url))) continue
      known.add(key(item.url))
      if (key(item.url) === key(video.src)) current = items.length
      items.push(item)
    }
    if (previous === items.length) return controls.notice('duplicate')
    renderList()
    tracks.children[previous].scrollIntoView({ block: 'nearest' })
    return
  }
  const extensions = await formats
  const subtitle = files.find(file => /\.(srt|vtt|smi|sami)$/i.test(file.name))
  const videos = files.filter(file =>
    file.type.startsWith('video/') || extensions.some(ext => file.name.toLowerCase().endsWith(ext))
  )
  if (videos.length > 1) {
    const token = revision
    const dropped = await window.player.playlistDrop(videos, true)
    if (token !== revision) return
    if (dropped.length) {
      revision++
      listReady = Promise.resolve()
      const unique = new Map()
      for (const item of dropped) {
        const key = window.player.windows ? item.url.toLowerCase() : item.url
        if (!unique.has(key)) unique.set(key, item)
      }
      document.querySelector('#filter').value = ''
      items = [...unique.values()]
      current = resumeIndex = 0
      renderList()
      return playFile(items[0], items[0].url, true, subtitle)
    }
  }
  const file = videos[0]
  if (!file && subtitle && video.src) return controls.drop(subtitle)
  if (!file) return controls.notice('dropVideo')
  if (window.player.drop(file)) pendingSubtitle = subtitle && { video: file.name, file: subtitle }
  else playFile(file, undefined, false, subtitle)
})

controls = createControls()
window.player.onOpen(({ name, url }) => {
  const subtitle = pendingSubtitle?.video === name ? pendingSubtitle.file : null
  pendingSubtitle = null
  playFile({ name }, url, false, subtitle)
})

async function playFile(file, url, fromList = false, subtitle) {
  if (!fromList || video.src !== url || video.error || subtitle) {
    clearFailure()
    controls.reset()
    holdFrame()
    if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src)
    settings.delay = 0
    if (!fromList) document.querySelector('#filter').value = ''
    fileName = file.name
    document.title = `${fileName} - ${appTitle}`
    video.src = url || URL.createObjectURL(file)
    controls.start(subtitle)
    if (!lastFrame.hidden) {
      frameRequest = video.requestVideoFrameCallback(releaseFrame)
    }
    if (!fromList) rebuildList()
  }

  try {
    await video.play()
  } catch (error) {
    if (error.name === 'NotAllowedError') controls.notice('play')
  }
}

video.addEventListener('loadeddata', () => {
  if (!video.videoWidth && video.src) diagnose(0, true)
})

video.addEventListener('error', () => {
  if (!video.error || video.error.code === 1) return
  releaseFrame()
  document.title = appTitle
  diagnose(video.error.code)
})
