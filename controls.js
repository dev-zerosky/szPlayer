function setupPreview(seek, popup, time) {
  const canvas = popup.querySelector('canvas')
  const label = popup.querySelector('span')
  const context = canvas.getContext('2d', { alpha: false })
  let source, target, requested, pending, release, lastSeek = 0
  let enabled = settings.thumbnails !== false
  let hoverTimer, ready = false

  function dispose() {
    clearTimeout(pending)
    clearTimeout(release)
    if (source) {
      source.onloadedmetadata = source.onseeked = source.onerror = null
      source.removeAttribute('src')
      source.load()
      source = null
    }
    canvas.hidden = true
    canvas.width = canvas.height = 0
  }

  function hide() {
    clearTimeout(hoverTimer)
    ready = false
    popup.hidden = true
    canvas.hidden = true
    clearTimeout(pending)
    clearTimeout(release)
    if (source) release = setTimeout(dispose, 5000)
  }

  function reset() {
    hide()
    dispose()
  }

  function draw() {
    if (!ready || !source || popup.hidden || source.seeking || source.readyState < 2) return
    const scale = Math.min(380 / source.videoWidth, 214 / source.videoHeight, 1)
    canvas.width = Math.max(1, Math.round(source.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(source.videoHeight * scale))
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    canvas.hidden = false
  }

  // Seek only the muted, detached decoder. Coalesce rapid pointer moves.
  function update() {
    if (!ready || popup.hidden) return
    if (!source) {
      source = document.createElement('video')
      source.muted = true
      source.preload = 'metadata'
      source.onloadedmetadata = update
      source.onseeked = () => {
        draw()
        if (requested !== target) schedule()
      }
      source.onerror = dispose
      source.src = video.src
      return
    }
    if (!source.readyState || source.seeking) return
    if (source.readyState >= 2 && Math.abs(source.currentTime - target) < 0.01) return draw()
    lastSeek = performance.now()
    requested = target
    source.currentTime = requested
  }

  function schedule() {
    clearTimeout(pending)
    pending = setTimeout(update, Math.max(0, 80 - (performance.now() - lastSeek)))
  }

  function move(event) {
    if (event.pointerType !== 'mouse' || event.buttons !== 0) return hide()
    if (seek.disabled || video.error || !Number.isFinite(video.duration) || !video.duration) return reset()
    const rect = seek.getBoundingClientRect()
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left))
    // Match the 12px range thumb's travel, including at the two endpoints.
    const fraction = Math.max(0, Math.min(1, (x - 6) / Math.max(1, rect.width - 12)))
    const seconds = fraction * video.duration
    popup.style.setProperty('--pointer', x + 'px')
    label.textContent = time(seconds)
    if (popup.hidden && enabled && video.videoWidth) {
      // Wait once per hover, even when the pointer keeps moving.
      hoverTimer = setTimeout(() => {
        ready = true
        update()
      }, 150)
    }
    popup.hidden = false
    clearTimeout(release)
    if (!enabled || !video.videoWidth) return
    target = Math.min(seconds, Math.max(0, video.duration - 0.01))
    if (ready) schedule()
  }

  seek.addEventListener('pointerdown', hide)
  seek.addEventListener('pointermove', move)
  seek.addEventListener('pointerleave', hide)
  seek.addEventListener('pointercancel', hide)
  window.addEventListener('blur', hide)
  video.addEventListener('error', reset)
  video.addEventListener('emptied', reset)
  return {
    reset,
    get enabled() { return enabled },
    toggle() {
      enabled = !enabled
      reset()
      window.player.saveSettings({ thumbnails: enabled })
    }
  }
}

function createControls() {
  const $ = selector => document.querySelector(selector)
  const buttons = Object.fromEntries([...document.querySelectorAll('[data-cmd]')].map(b => [b.dataset.cmd, b]))
  const seek = $('#seek')
  const volume = $('#volume')
  const clock = $('#clock')
  const preview = setupPreview(seek, $('#hover-time'), time)
  const osd = $('#osd')
  const captions = $('#captions')
  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4]
  let pinned = Boolean(settings.pinned)
  let resume = settings.resume !== false
  let showCaptions = settings.captions !== false
  let speed = settings.speed || 1
  let subtitle, request = 0
  let a = null, b = null
  let timer, loopFrame
  let savedAt = 0
  let clearedAt = null
  let activeUrl = ''
  let metadataReady = false
  let saving = false
  let firstClick

  function canCapture() {
    return !saving && !video.error && video.readyState >= 2 && video.videoWidth > 0
  }

  async function captureFrame() {
    if (!canCapture()) return
    const canvas = document.createElement('canvas')
    const name = fileName
    const timestamp = Math.round(video.currentTime * 1000)
    saving = true
    buttons.capture.disabled = true
    try {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d').drawImage(video, 0, 0)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const status = await window.player.saveFrame(bytes, name, timestamp)
      if (status) notice(status)
    } catch {
      notice('captureError')
    } finally {
      canvas.width = canvas.height = 0
      saving = false
      buttons.capture.disabled = !canCapture()
    }
  }

  function time(seconds) {
    const n = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0
    const pad = value => String(value).padStart(2, '0')
    return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60)
  }
  let noticeKey
  function notify(text, duration = 1400) {
    noticeKey = null
    clearTimeout(timer)
    osd.textContent = text
    if (text) timer = setTimeout(() => { osd.textContent = '' }, duration)
  }
  function notice(key) {
    notify(t[key], 3500)
    noticeKey = key
  }
  function label(element, text) {
    element.title = text
    element.setAttribute('aria-label', text)
  }
  function pressed(key, value) {
    buttons[key].setAttribute('aria-pressed', String(Boolean(value)))
  }
  function fill(input) {
    input.style.setProperty('--fill', (100 * input.valueAsNumber / Number(input.max)) + '%')
  }
  function updateVolume() {
    volume.value = video.muted ? 0 : Math.round(video.volume * 100)
    fill(volume)
    pressed('mute', video.muted)
    buttons.mute.querySelector('path').setAttribute('d', 'M3 9h4l5-4v14l-5-4H3z' +
      (volume.value === '0' ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14'))
  }
  function setVolume(value) {
    video.volume = Math.max(0, Math.min(100, value)) / 100
    video.muted = false
    updateVolume()
    notify(t.volume + '  ' + volume.value + '%')
  }
  function paintTime() {
    const end = Number.isFinite(video.duration) ? video.duration : 0
    seek.disabled = !end
    seek.max = end || 1
    seek.value = end ? video.currentTime : 0
    fill(seek)
    clock.textContent = time(video.currentTime) + ' / ' + time(end)
    seek.setAttribute('aria-valuetext', clock.textContent)
  }
  function refresh() {
    const ready = Boolean(video.src && !video.error)
    const labels = {
      capture: t.capture + ' (C)',
      open: t.open + ' (' + mod + 'O)', previous: t.previous + ' (PgUp)', next: t.next + ' (PgDn)',
      'play-pause': ready ? t.toggle + ' (Space)' : t.open, mute: t.mute + ' (M)',
      loop: t.repeatOne + ' (' + mod + 'L)', speed: t.speed, subtitle: t.subtitle + ' (S)',
      pinned: t.pinned + ' (T)', fullscreen: (document.fullscreenElement ? t.exitFullscreen : t.fullscreen) + ' (Enter)',
      ab: a === null ? t.markA + ' (A)' : b === null ? t.markB + ' (B)' : t.resetAB + ' (R)'
    }
    for (const [key, text] of Object.entries(labels)) label(buttons[key], text)
    label(volume, t.volume)
    seek.setAttribute('aria-label', t.seek)
    buttons.previous.disabled = previousIndex() < 0
    buttons.next.disabled = nextIndex() >= items.length
    buttons.subtitle.disabled = !ready
    buttons.capture.disabled = !canCapture()
    buttons.ab.disabled = !ready || !Number.isFinite(video.duration)
    buttons.ab.textContent = a === null ? 'A–B' : b === null ? 'A–' : 'A↔B'
    buttons.speed.textContent = speed + '×'
    buttons['play-pause'].querySelector('path').setAttribute('d', video.paused ?
      'M7 4v16l13-8Z' : 'M6 5h4v14H6zM14 5h4v14h-4z')
    buttons.fullscreen.querySelector('path').setAttribute('d', document.fullscreenElement ?
      'M9 4v5H4m11-5v5h5M4 15h5v5m11-5h-5v5' : 'M4 9V4h5M15 4h5v5m0 6v5h-5M9 20H4v-5')
    pressed('pinned', pinned)
    pressed('loop', video.loop)
    pressed('ab', a !== null)
    pressed('subtitle', subtitle && showCaptions)
    updateVolume()
    paintTime()
  }

  function paintCaption() {
    const now = video.currentTime - (settings.delay || 0)
    const cues = subtitle?.cues
    let text = ''
    if (showCaptions && cues) {
      let low = 0, high = cues.length
      while (low < high) {
        const mid = (low + high) >> 1
        if (cues[mid].start <= now) low = mid + 1
        else high = mid
      }
      const lines = []
      for (let i = low - 1; i >= 0 && subtitle.latestEnd[i] > now; i--) {
        if (cues[i].end > now) lines.push(cues[i].text)
      }
      text = lines.reverse().join('\n')
    }
    if (captions.textContent !== text) captions.textContent = text
  }
  async function loadCaption(source, automatic = false) {
    const id = ++request
    const result = await source.catch(() => ({ error: true }))
    if (id !== request || !result) return
    if (result.error) return notice('subFail')
    // The latest end in each prefix lets us skip expired cues even after seeking backwards.
    let latest = 0
    const latestEnd = result.cues.map(cue => (latest = Math.max(latest, cue.end)))
    subtitle = { cues: result.cues, latestEnd }
    showCaptions = true
    if (!automatic) window.player.saveSettings({ captions: true })
    paintCaption()
    refresh()
    if (!automatic) notify(result.name)
  }
  function savePosition(closing = false) {
    if (!metadataReady || !resume || !activeUrl.startsWith('file:') || !Number.isFinite(video.duration)) return
    const pos = video.currentTime
    if (clearedAt !== null && Math.abs(pos - clearedAt) < 1) return
    clearedAt = null
    const finished = video.ended || video.duration - pos < Math.min(5, video.duration * 0.05)
    window.player.position(activeUrl, finished || pos < 2 ? 0 : pos, closing)
    savedAt = Date.now()
  }
  function reset() {
    firstClick = null
    preview.reset()
    savePosition()
    metadataReady = false
    clearedAt = null
    activeUrl = ''
    request++
    subtitle = null
    paintCaption()
    setRange(null, null)
    notify('')
  }
  function start(file) {
    activeUrl = video.src
    video.defaultPlaybackRate = video.playbackRate = speed
    if (file) loadCaption(window.player.dropSubtitle(file))
    else if (showCaptions && activeUrl.startsWith('file:')) loadCaption(window.player.findSubtitle(activeUrl), true)
    refresh()
  }

  function setRange(start, end) {
    a = start
    b = end
    for (const [id, position] of [['#point-a', a], ['#point-b', b]]) {
      const marker = $(id)
      marker.hidden = position === null
      if (position !== null) marker.style.left = 100 * position / video.duration + '%'
    }
    cancelAnimationFrame(loopFrame)
    if (b !== null && !video.paused) loopFrame = requestAnimationFrame(checkRange)
    refresh()
  }
  function checkRange() {
    if (b === null || video.paused) return
    if (!video.seeking && video.currentTime >= b) video.currentTime = a
    loopFrame = requestAnimationFrame(checkRange)
  }
  function repeatEnd() {
    if (b === null) return false
    video.currentTime = a
    runCommand('play-pause')
    return true
  }
  function mark(key) {
    if (!Number.isFinite(video.duration)) return
    if (key === 'markA') {
      setRange(video.currentTime, null)
      notify('A  ' + time(a))
    } else if (key === 'markB') {
      if (a === null || video.currentTime <= a + 0.1) return notice('invalidAB')
      setRange(a, video.currentTime)
      video.currentTime = a
      notify('A  ' + time(a) + '   ↔   B  ' + time(b))
    } else {
      setRange(null, null)
      notify(t.resetAB)
    }
  }

  const rateMenu = () => speeds.map(value => ({
    label: value + '×', command: 'speed-' + value, radio: true, checked: speed === value
  }))
  const subMenu = () => [
    { label: t.subOpen, command: 'subOpen', key: mod + 'U', disabled: !video.src || !!video.error },
    { label: t.captionSettings, command: 'captionSettings' },
    { label: t.subShow, command: 'subShow', key: 'S', checked: showCaptions }
  ]
  function menu() {
    const canMark = Boolean(video.src && !video.error && Number.isFinite(video.duration))
    return {
      speed: { label: t.speed, children: rateMenu() },
      capture: { label: t.capture, command: 'capture', key: 'C', disabled: !canCapture() },
      subtitle: { label: t.subtitle, children: subMenu() },
      ab: { label: t.ab, disabled: !canMark, children: [
        { label: t.markA, command: 'markA', key: 'A', disabled: !canMark },
        { label: t.markB, command: 'markB', key: 'B', disabled: a === null },
        { label: t.resetAB, command: 'resetAB', key: 'R', disabled: a === null }
      ] },
      thumbnails: { label: t.thumbnails, command: 'thumbnails', checked: preview.enabled },
      pinned: { label: t.pinned, command: 'pinned', key: 'T', checked: pinned }
    }
  }
  function command(key) {
    if (key === 'capture') {
      captureFrame()
      return true
    }
    if (key === 'play-pause' || key === 'fullscreen') firstClick = null
    if (key.startsWith('speed-')) {
      const value = Number(key.slice(6))
      if (!speeds.includes(value)) return true
      video.defaultPlaybackRate = video.playbackRate = speed = value
      window.player.saveSettings({ speed })
      notify(t.speed + '  ' + speed + '×')
    } else if (key === 'mute') {
      video.muted = !video.muted
      notify(video.muted ? t.mute : t.volume + '  ' + Math.round(video.volume * 100) + '%')
    } else if (key === 'thumbnails') {
      preview.toggle()
      notify(t.thumbnails + '  ' + (preview.enabled ? t.onLabel : t.offLabel))
    } else if (key === 'pinned') {
      pinned = !pinned
      window.player.saveSettings({ pinned })
      notify(t.pinned + '  ' + (pinned ? t.onLabel : t.offLabel))
    } else if (key === 'resume') {
      resume = !resume
      window.player.saveSettings({ resume })
      notify(t.resume + '  ' + (resume ? t.onLabel : t.offLabel))
    } else if (key === 'clearPositions') {
      clearedAt = video.currentTime
      window.player.saveSettings({ clearPositions: true })
      notify(t.cleared)
    } else if (key === 'subOpen') {
      if (video.src) loadCaption(window.player.chooseSubtitle())
    } else if (key === 'subShow') {
      showCaptions = !showCaptions
      window.player.saveSettings({ captions: showCaptions })
      if (!showCaptions) request++
      else if (!subtitle && activeUrl) loadCaption(window.player.findSubtitle(activeUrl))
      paintCaption()
      notify(t.subtitle + '  ' + (showCaptions ? t.onLabel : t.offLabel))
    } else if (['markA', 'markB', 'resetAB'].includes(key)) mark(key)
    else return false
    refresh()
    return true
  }
  function keydown(event) {
    if (event.isComposing || event.altKey || event.shiftKey) return
    const ctrl = event.ctrlKey || event.metaKey
    let key = ctrl ? (event.code === 'KeyU' ? 'subOpen' : null) :
      ({ KeyC: 'capture', KeyM: 'mute', KeyT: 'pinned', KeyS: 'subShow', KeyA: 'markA', KeyB: 'markB', KeyR: 'resetAB', Backslash: 'speed-1' })[event.code]
    if (!ctrl && ['BracketLeft', 'BracketRight'].includes(event.code)) {
      const index = speeds.indexOf(speed) + (event.code === 'BracketRight' ? 1 : -1)
      key = 'speed-' + speeds[Math.max(0, Math.min(speeds.length - 1, index))]
    }
    if (!key) return false
    event.preventDefault()
    if (!event.repeat) runCommand(key)
    return true
  }
  for (const [key, button] of Object.entries(buttons)) {
    button.onclick = () => {
      if (key === 'speed' || key === 'subtitle') {
        const rect = button.getBoundingClientRect()
        playerMenu.open({ clientX: rect.left, clientY: rect.top }, key === 'speed' ? rateMenu() : subMenu(), runCommand)
      } else if (key === 'ab') runCommand(a === null ? 'markA' : b === null ? 'markB' : 'resetAB')
      else if (key === 'play-pause' && (!video.src || video.error)) runCommand('open')
      else runCommand(key)
    }
  }
  video.addEventListener('click', event => {
    if (event.detail > 1) return
    firstClick = null
    if (event.defaultPrevented || event.button !== 0 || !video.src || video.error) return
    const before = { paused: video.paused, position: video.currentTime }
    runCommand('play-pause')
    firstClick = before
  })
  video.addEventListener('dblclick', event => {
    if (event.defaultPrevented || event.button !== 0) return
    if (firstClick?.paused) {
      video.pause()
      if (video.readyState && video.currentTime !== firstClick.position) video.currentTime = firstClick.position
    } else if (firstClick && video.paused) {
      runCommand('play-pause')
    }
    runCommand('fullscreen')
  })
  window.addEventListener('blur', () => { firstClick = null })
  $('#screen').addEventListener('wheel', event => {
    if (event.ctrlKey || !event.deltaY || helpDialog.open) return
    event.preventDefault()
    setVolume(Math.round(video.volume * 100) - Math.sign(event.deltaY) * 5)
  }, { passive: false })
  volume.oninput = () => setVolume(volume.valueAsNumber)
  seek.oninput = () => {
    video.currentTime = seek.valueAsNumber
    paintTime()
    notify(clock.textContent)
  }
  video.addEventListener('loadedmetadata', () => {
    if (!activeUrl || activeUrl !== video.src) return
    metadataReady = true
    video.playbackRate = speed
    const pos = resume && activeUrl.startsWith('file:') ? window.player.position(activeUrl) : 0
    if (pos > 0 && pos < video.duration) {
      video.currentTime = pos
      notify(t.resume + '  ' + time(pos))
    }
    refresh()
  })
  video.addEventListener('timeupdate', () => {
    if (b !== null && !video.paused && !video.seeking && video.currentTime >= b) video.currentTime = a
    paintTime()
    paintCaption()
    if (!video.paused && Date.now() - savedAt > 5000) savePosition()
  })
  video.addEventListener('play', () => {
    cancelAnimationFrame(loopFrame)
    if (b !== null) loopFrame = requestAnimationFrame(checkRange)
    refresh()
  })
  video.addEventListener('pause', () => { savePosition(); refresh() })
  video.addEventListener('seeked', () => {
    paintTime()
    paintCaption()
    if (video.paused) savePosition()
  })
  video.addEventListener('volumechange', updateVolume)
  for (const type of ['durationchange', 'loadeddata', 'canplay', 'emptied', 'error']) video.addEventListener(type, refresh)
  document.addEventListener('fullscreenchange', refresh)
  window.addEventListener('beforeunload', () => savePosition(true))
  refresh()
  video.addEventListener('playing', () => {
    if (['play', 'error', 'codec'].includes(noticeKey)) notify('')
  })
  return {
    paintCaption, time, start, reset, refresh, notice, keydown, command, menu, repeatEnd,
    loopNotice: () => notify(t.repeatOne + '  ' + (video.loop ? t.onLabel : t.offLabel)),
    resumeEnabled: () => resume, seekNotice: () => notify(time(video.currentTime) + ' / ' + time(video.duration)),
    drop: file => loadCaption(window.player.dropSubtitle(file))
  }
}
