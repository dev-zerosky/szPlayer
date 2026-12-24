const path = require('node:path')
// Extensions are candidates for opening, not guarantees about the codecs inside.
const formats = [
  '.mp4', '.m4v', '.mp4v', '.mpg4', '.f4v', '.mov', '.qt', '.mqv',
  '.3gp', '.3gpp', '.3g2', '.3gp2', '.3gpp2',
  '.webm', '.mkv', '.mk3d', '.ogv', '.ogg', '.ogm', '.ogx',
  '.avi', '.divx', '.mpeg', '.mpg', '.mpe', '.m1v', '.m2v', '.m2p',
  '.ts', '.mts', '.m2ts', '.m2t', '.vob', '.wmv', '.asf', '.flv'
]
function extension(name) {
  const ext = path.extname(name).toLowerCase()
  return formats.includes(ext) ? ext : null
}

function videoArgument(args) {
  const drive = /^[a-z]:[\\/]/i
  const share = /^\\\\(?!\.{1,2}\\)[^\\/:*?"<>|]+\\[^\\/:*?"<>|]+\\.+/
  return args.find(arg => (drive.test(arg) || share.test(arg)) && extension(arg))
}

module.exports = { formats, extension, videoArgument }
