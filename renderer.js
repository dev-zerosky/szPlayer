const input = document.querySelector('input')
const video = document.querySelector('video')
const message = document.querySelector('#status')

const appTitle = document.title
let fileName = ''
let messageTimer

function showMessage(text) {
  clearTimeout(messageTimer)
  message.textContent = text
  if (text) messageTimer = setTimeout(() => { message.textContent = '' }, 3500)
}

window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
    event.preventDefault()
    if (!event.repeat) input.click()
  }
})

video.addEventListener('playing', () => {
  document.title = fileName
  window.player.playing(fileName)
  showMessage('')
})

for (const event of ['pause', 'ended', 'emptied', 'error']) {
  video.addEventListener(event, () => { document.title = appTitle })
}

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

window.addEventListener('drop', event => {
  event.preventDefault()
  document.body.classList.remove('dragging')
  const file = Array.from(event.dataTransfer.files).find(file =>
    file.type.startsWith('video/') || /\.(mp4|m4v|webm|mkv|mov|avi|ogv|mpeg|mpg|ts|m2ts|wmv|flv|3gp)$/i.test(file.name)
  )
  if (file) playFile(file)
  else showMessage('동영상 파일을 놓아 주세요.')
})

window.player.onOpen(({ name, url }) => playFile({ name }, url))

async function playFile(file, url) {
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src)
  document.title = appTitle
  fileName = file.name
  showMessage('')
  video.src = url || URL.createObjectURL(file)

  try {
    await video.play()
  } catch (error) {
    if (error.name === 'NotAllowedError') showMessage('재생 버튼을 눌러 주세요.')
  }
}

video.addEventListener('error', () => {
  showMessage('동영상을 재생할 수 없습니다. 파일과 코덱을 확인하세요.')
})
