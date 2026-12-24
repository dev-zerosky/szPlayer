const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads')
const fs = require('node:fs/promises')

function describe(tracks) {
  const clean = value => String(value ?? '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 64)
  function codecs(type) {
    return tracks.filter(track => track['@type'] === type).slice(0, 4).map(track => {
      const format = clean(track.Format)
      const id = clean(track.CodecID)
      return format && id && id !== format ? format + ' (' + id + ')' : format || id
    }).filter(Boolean).join(', ')
  }
  return {
    container: clean(tracks.find(track => track['@type'] === 'General')?.Format),
    video: codecs('Video'), audio: codecs('Audio')
  }
}

async function inspect(file) {
  const stat = await fs.stat(file)
  if (!stat.isFile()) return { issue: 'unreadable' }
  if (!stat.size) return { issue: 'emptyFile' }
  const handle = await fs.open(file, 'r')
  let media
  try {
    media = await require('mediainfo.js').mediaInfoFactory({ chunkSize: 128 * 1024 })
    let remaining = 12 * 1024 * 1024
    const result = await media.analyzeData(stat.size, async (size, offset) => {
      if (size > remaining || size < 0 || offset < 0) throw Error('Read limit')
      remaining -= size
      const buffer = Buffer.alloc(size)
      const { bytesRead } = await handle.read(buffer, 0, size, offset)
      return buffer.subarray(0, bytesRead)
    })
    const tracks = result.media?.track || []
    const fps = Number(tracks.find(track => track['@type'] === 'Video')?.FrameRate)
    return { ...describe(tracks), bytes: stat.size, fps: Number.isFinite(fps) ? fps : null }
  } finally {
    media?.close()
    await handle.close()
  }
}

// Keep parsing and the WASM heap off the Electron main thread.
function probe(file, signal) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve({})
    const worker = new Worker(__filename, { workerData: file })
    let finished = false
    const cancel = () => finish({})
    const timer = setTimeout(cancel, 8000)
    function finish(result) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      resolve(result)
      worker.terminate()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    worker.once('message', finish)
    worker.once('error', cancel)
    worker.once('exit', cancel)
  })
}

if (!isMainThread) {
  inspect(workerData).then(result => parentPort.postMessage(result), error => {
    const issue = error.code === 'ENOENT' ? 'missingFile'
      : ['EACCES', 'EPERM', 'EIO', 'EBUSY'].includes(error.code) ? 'unreadable' : null
    parentPort.postMessage({ issue })
  })
}
module.exports = { probe, describe }
