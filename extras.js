const byId = id => document.getElementById(id)
const preferences = byId('preferences')
const prefBody = byId('pref-body')
const filterInput = byId('filter')
const watched = new Map()
const supportDialog = byId('support')
const supportButton = byId('support-window')
supportButton.onclick = () => {
  byId('support-title').textContent = t.supportTitle
  byId('support-text').textContent = t.supportText
  byId('support-notice').textContent = t.supportNotice
  byId('ko-fi').querySelector('span').textContent = t.supportAction
  supportDialog.querySelector('form button').setAttribute('aria-label', t.close)
  supportDialog.showModal()
}
byId('ko-fi').onclick = async event => {
  const button = event.currentTarget
  button.disabled = true
  const opened = await window.player.openKoFi().catch(() => false)
  byId('support-notice').textContent = opened ? t.supportNotice : t.supportFailed
  button.disabled = false
}

function translateExtras() {
  supportButton.setAttribute('aria-label', t.supportLink)
  supportButton.title = t.supportLink
  byId('welcome').querySelector('strong').textContent = t.drop
  byId('browse').textContent = t.openVideo + '  ·  ' + mod + 'O'
  filterInput.placeholder = t.search
  filterInput.setAttribute('aria-label', t.search)
  for (const [id, label] of [['more', t.more], ['list-options', t.more], ['sort-list', t.sortBy]]) {
    byId(id).title = label
    byId(id).setAttribute('aria-label', label)
  }
}
translateExtras()
byId('browse').onclick = () => runCommand('open')

function popup(button, entries) {
  const rect = button.getBoundingClientRect()
  playerMenu.open({ clientX: rect.left, clientY: rect.top }, entries, runCommand)
}

function listPlayback() {
  return ['repeatList', 'shuffle'].map(command => ({ command, label: t[command], checked: !!settings[command] }))
}
byId('sort-list').onclick = event => popup(event.currentTarget, sortMenu())
byId('list-options').onclick = event => popup(event.currentTarget, [
  ...listPlayback(), null,
  { label: t.mode, children: Array.from(mode.options, option => ({
    label: option.text, command: 'mode-' + option.value, checked: option.selected, radio: true
  })) },
  { label: t.rebuildList, command: 'rebuild-list', disabled: !video.src.startsWith('file:') || mode.value === 'off' },
  { label: t.clearList, command: 'clear-list', disabled: !items.length }
])
byId('more').onclick = event => {
  const commands = controls.menu()
  const hidden = key => !document.querySelector('[data-cmd="' + key + '"]').offsetWidth
  const extras = []
  for (const command of ['open', 'previous', 'next', 'loop', 'mute']) {
    const button = document.querySelector('[data-cmd="' + command + '"]')
    if (hidden(command)) extras.push({ command, label: command === 'loop' ? t.repeatOne : t[command], disabled: button.disabled,
      ...(command === 'loop' ? { checked: video.loop } : {}) })
  }
  if (!byId('volume').offsetWidth) extras.push({ label: t.volume, children:
    Array.from({ length: 11 }, (_, i) => ({ label: i * 10 + '%', command: 'volume-' + i * 10 })) })
  popup(event.currentTarget, [
    ...extras,
    ...(!byId('clock').offsetWidth && video.src ? [{ label: byId('clock').textContent, disabled: true }] : []),
    ...(hidden('speed') ? [commands.speed] : []),
    ...(hidden('subtitle') ? [commands.subtitle] : []),
    commands.ab, commands.capture, null,
    { label: t.details, command: 'details', disabled: !video.src || !!video.error },
    { label: t.recent, command: 'recent' },
    { label: t.preferences, command: 'preferences', key: mod + ',' }
  ])
}

function paintRow(row, state) {
  if (!row || !state) return
  const { time, duration } = state
  let stamp = row.querySelector('small')
  if (!stamp) stamp = row.appendChild(document.createElement('small'))
  stamp.textContent = controls.time(duration)
  row.style.setProperty('--watched', Math.min(100, time / duration * 100) + '%')
}
function updateRows() {
  const query = filterInput.value.trim().toLowerCase()
  let matches = 0
  items.forEach((item, i) => {
    const row = tracks.children[i]
    row.hidden = !item.name.toLowerCase().includes(query)
    if (!row.hidden) matches++
    paintRow(row, watched.get(item.url))
  })
  tracks.dataset.empty = items.length && !matches ? t.noMatch : ''
}
filterInput.oninput = updateRows
function trackProgress() {
  if (!Number.isFinite(video.duration) || !video.duration || video.currentSrc !== video.src) return
  const state = { time: video.currentTime, duration: video.duration }
  watched.set(video.src, state)
  if (watched.size > 500) watched.delete(watched.keys().next().value)
  if (items[current]?.url === video.src) paintRow(tracks.children[current], state)
}
video.addEventListener('timeupdate', trackProgress)
video.addEventListener('loadedmetadata', trackProgress)

let playingMedia = false
function updateDisplay() {
  window.player.displayAwake(playingMedia && settings.preventSleep !== false)
}
video.addEventListener('playing', () => {
  playingMedia = true
  updateDisplay()
  window.player.recordVideo(video.src)
})
for (const type of ['pause', 'ended', 'error', 'emptied', 'waiting', 'loadstart']) {
  video.addEventListener(type, () => {
    playingMedia = false
    updateDisplay()
  })
}

function saveExtra(key, value) {
  if (key === 'repeatList') return setRepeat(value ? 'all' : 'none')
  settings[key] = value
  if (key !== 'delay') window.player.saveSettings({ [key]: value })
  if (key === 'preventSleep') updateDisplay()
  if (key === 'shuffle') resetShuffle()
  controls.refresh()
}

function element(tag, text, parent = prefBody) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  parent.append(node)
  return node
}
function dialogPage(title) {
  byId('pref-title').textContent = title
  preferences.querySelector('button').setAttribute('aria-label', t.close)
  prefBody.replaceChildren()
  prefBody.scrollTop = 0
  if (!preferences.open) preferences.showModal()
}
function action(label, callback) {
  const button = element('button', label)
  button.onclick = callback
  return button
}
function field(key, type) {
  const row = element('label')
  element('span', key === 'language' && language !== 'en' ? t.language + ' / Language' : t[key], row)
  const input = element(type === 'select' ? 'select' : 'input', undefined, row)
  if (type !== 'select') input.type = type
  return input
}
function choose(key, options, value, change) {
  const input = field(key, 'select')
  for (const [code, name] of Object.entries(options)) input.add(new Option(name, code))
  input.value = value
  input.onchange = () => change(input.value)
}
function toggleOption(key, checked, change = value => saveExtra(key, value)) {
  const input = field(key, 'checkbox')
  input.checked = checked
  input.onchange = () => change(input.checked)
}
function styleCaptions() {
  const style = byId('captions').style
  style.fontFamily = settings.captionFont || 'system-ui'
  style.color = settings.captionColor || '#ffffff'
  style.fontSize = 'calc(clamp(16px, 3.1cqw, 54px) * ' + (settings.captionSize || 100) / 100 + ')'
  style.setProperty('--bottom', (settings.captionBottom ?? 6) + '%')
  style.webkitTextStroke = (settings.captionEdge ?? 1) + 'px black'
  controls.paintCaption()
}
styleCaptions()
function captionPage() {
  dialogPage(t.captionSettings)
  const sample = element('p', t.subtitle)
  sample.id = 'caption-sample'
  function change(key, value) {
    saveExtra(key, value)
    styleCaptions()
    const style = byId('captions').style
    sample.style.fontFamily = style.fontFamily
    sample.style.color = style.color
    sample.style.webkitTextStroke = style.webkitTextStroke
    sample.style.fontSize = (settings.captionSize || 100) / 5 + 'px'
  }
  choose('captionFont', { 'system-ui': t.systemFont, serif: 'Serif', monospace: 'Monospace' },
    settings.captionFont || 'system-ui', value => change('captionFont', value))
  const color = field('captionColor', 'color')
  color.value = settings.captionColor || '#ffffff'
  color.oninput = () => change('captionColor', color.value)
  for (const [key, min, max, step, fallback, unit] of [
    ['delay', -30, 30, 0.1, 0, ' s'], ['captionSize', 60, 200, 5, 100, '%'],
    ['captionEdge', 0, 4, 1, 1, ' px'], ['captionBottom', 0, 40, 1, 6, '%']
  ]) {
    const input = field(key, 'range')
    Object.assign(input, { min, max, step, value: settings[key] ?? fallback })
    const output = element('output', input.value + unit, input.parentElement)
    input.oninput = () => {
      output.textContent = input.value + unit
      change(key, input.valueAsNumber)
    }
  }
  change('delay', settings.delay || 0)
  element('p', t.delayHint)
  action(t.resetStyle, () => {
    for (const [key, value] of Object.entries({ captionColor: '#ffffff', captionFont: 'system-ui',
      captionSize: 100, captionEdge: 1, captionBottom: 6, delay: 0 })) change(key, value)
    captionPage()
  })
}


function preferencesPage() {
  dialogPage(t.preferences)
  element('h2', t.file)
  choose('language', Object.fromEntries(Object.entries(locales).map(([key, value]) => [key, value.name])),
    language, value => {
      applyLanguage(value)
      translateExtras()
      window.player.saveSettings({ language })
      preferencesPage()
    })
  toggleOption('multipleWindows', multipleWindows, value => window.player.saveSettings({ multipleWindows: value }))
  toggleOption('recordRecent', settings.recordRecent, value => saveExtra('recordRecent', value))
  element('p', t.historyHint)
  action(t.recent, recentPage)
  const clearButton = action(t.clearRecent, () => {
    window.player.saveSettings({ clearRecent: true })
    clearButton.textContent = t.recentCleared
  })
  element('h2', t.playback)
  const options = controls.menu()
  for (const key of ['pinned', 'resume', 'thumbnails']) {
    toggleOption(key, key === 'resume' ? controls.resumeEnabled() : options[key].checked,
      () => controls.command(key))
  }
  toggleOption('preventSleep', settings.preventSleep !== false)
  action(t.captionSettings, captionPage)
  element('h2', t.playlist)
  choose('mode', Object.fromEntries(Array.from(mode.options, o => [o.value, o.text])), mode.value, changeMode)
  choose('sortBy', Object.fromEntries(sortMenu().slice(0, -2).map(o => [o.command.slice(5), o.label])),
    playlistSort, value => {
      playlistSort = value
      window.player.saveSettings({ playlistSort })
      sortList()
    })
  toggleOption('repeatList', settings.repeatList)
  toggleOption('shuffle', settings.shuffle)
  element('p', settings.title)
}
async function recentPage() {
  dialogPage(t.recent)
  const marker = element('p', t.loading)
  const names = await window.player.recentVideos()
  if (!marker.isConnected) return
  marker.textContent = names.length ? t.historyHint : t.noRecent
  names.forEach((name, index) => {
    const button = action(name, () => {
      preferences.close()
      window.player.openRecent(index)
    })
    button.className = 'recent-item'
    button.title = name
  })
  if (names.length) action(t.clearRecent, () => {
    window.player.saveSettings({ clearRecent: true })
    recentPage()
  })
  action(t.preferences, preferencesPage)
}
async function detailsPage() {
  const url = video.src
  dialogPage(t.details)
  const name = element('p', fileName)
  const info = await window.player.mediaInfo(url)
  if (!name.isConnected || url !== video.src) return
  for (const [key, value] of Object.entries({
    container: info.container, video: info.video, audio: info.audio,
    resolution: video.videoWidth && video.videoWidth + ' × ' + video.videoHeight,
    duration: controls.time(video.duration), fps: info.fps && info.fps + ' fps',
    bytes: info.bytes && (info.bytes / 1048576).toFixed(2) + ' MiB'
  })) {
    const row = element('div')
    element('span', t[key], row)
    element('bdi', value || '—', row)
  }
}
function extraCommand(command) {
  if (command === 'preferences') preferencesPage()
  else if (command === 'details') detailsPage()
  else if (command === 'recent') recentPage()
  else if (command === 'captionSettings') captionPage()
  else if (command === 'repeatList' || command === 'shuffle') saveExtra(command, !settings[command])
  else if (command.startsWith('volume-')) {
    video.volume = Number(command.slice(7)) / 100
    video.muted = false
  } else return false
  return true
}
