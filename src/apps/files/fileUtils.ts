/** The name as it will appear in a download: trimmed, with characters file systems reject replaced. */
export function fileBaseName(name: string, fallback: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '-') || fallback
}

/** A file's name without `extension` (e.g. `.palette.json`), or without its last extension if it doesn't end in that. */
export function stripExtension(fileName: string, extension?: string): string {
  if (extension && fileName.toLowerCase().endsWith(extension.toLowerCase())) return fileName.slice(0, -extension.length)
  return fileName.replace(/\.[^.]+$/, '')
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoked late: some browsers start reading the URL only after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The canvas couldn’t be encoded.'))), type),
  )
}
