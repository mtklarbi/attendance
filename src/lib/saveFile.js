import { Capacitor } from '@capacitor/core'

async function requestFsPermissions(Filesystem) {
  try { if (Filesystem?.requestPermissions) await Filesystem.requestPermissions() } catch (_) {}
}

async function saveNative(filename, text) {
  const Filesystem = Capacitor?.Plugins?.Filesystem
  const Share = Capacitor?.Plugins?.Share
  if (!Filesystem) throw new Error('Filesystem plugin not available')
  // Try public Downloads first
  try {
    await requestFsPermissions(Filesystem)
    const res = await Filesystem.writeFile({
      path: `Download/${filename}`,
      data: text,
      directory: 'EXTERNAL_STORAGE',
      encoding: 'utf8',
      recursive: true,
    })
    return { uri: res?.uri || res?.path || '', location: 'downloads' }
  } catch (_) {}

  // Fallback to app cache dir; then offer Share
  let uri
  try {
    const res = await Filesystem.writeFile({ path: filename, data: text, directory: 'CACHE', encoding: 'utf8' })
    uri = res?.uri || res?.path || ''
  } catch (e) {
    // Fallback to DATA dir
    const res = await Filesystem.writeFile({ path: filename, data: text, directory: 'DATA', encoding: 'utf8' })
    uri = res?.uri || res?.path || ''
  }
  if (Share) {
    try { await Share.share({ title: filename, text: '', url: uri, dialogTitle: 'Share CSV' }) } catch (_) {}
  }
  return { uri, location: 'app' }
}

export async function saveCsv(filename, csvText) {
  if (Capacitor.isNativePlatform()) {
    try { return await saveNative(filename, csvText) } catch (_) { /* fallthrough */ }
  }
  // Web/browser fallback: download via anchor
  const blob = new Blob([csvText], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  return { uri: null }
}
