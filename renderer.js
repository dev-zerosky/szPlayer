const input = document.querySelector('input')
const video = document.querySelector('video')
const message = document.querySelector('#status')
const formats = window.player.formats()
formats.then(list => { input.accept = ['video/*', ...list].join(',') })

const appTitle = document.title
let fileName = ''
let messageTimer

function showMessage(text) {
  clearTimeout(messageTimer)
  message.textContent = text
  if (text) messageTimer = setTimeout(() => { message.textContent = '' }, 3500)
}

window.addEventListener('keydown', event => {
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
    return
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
    event.preventDefault()
    if (!event.repeat) input.click()
  }
}, { capture: true })

video.addEventListener('playing', () => {
  window.player.playing(fileName)
  showMessage('')
})

input.addEventListener('change', () => {
  const file = input.files[0]
  input.value = ''
  if (file) playFile(file)
})

window.addEventListener('dragover', event => {
  event.preventDefault()
  if (!event.dataTransfer.types.includes('Files')) return
  event.dataTransfer.dropEffect = 'copy'
  document.body.classList.add('dragging')
})

window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('dragging')
})

window.addEventListener('drop', async event => {
  event.preventDefault()
  document.body.classList.remove('dragging')
  const files = Array.from(event.dataTransfer.files)
  const extensions = await formats
  const file = files.find(file =>
    file.type.startsWith('video/') || extensions.some(ext => file.name.toLowerCase().endsWith(ext))
  )
  if (file) playFile(file)
  else showMessage('동영상 파일을 놓아 주세요.')
})

window.player.onOpen(({ name, url }) => playFile({ name }, url))

async function playFile(file, url) {
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src)
  fileName = file.name
  document.title = `${fileName} - ${appTitle}`
  showMessage('')
  video.src = url || URL.createObjectURL(file)

  try {
    await video.play()
  } catch (error) {
    if (error.name === 'NotAllowedError') showMessage('재생 버튼을 눌러 주세요.')
  }
}

video.addEventListener('error', () => {
  document.title = appTitle
  showMessage('동영상을 재생할 수 없습니다. 파일과 코덱을 확인하세요.')
})
