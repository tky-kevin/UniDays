// 頭像裁切工具：選檔前檢查與把裁切區域輸出成 256×256 JPEG data URL。
// 只在瀏覽器使用（canvas／Image）；測試可注入替代的 cropAvatar。

export const AVATAR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number]
export const AVATAR_OUTPUT_SIZE = 256
export const MAX_AVATAR_SOURCE_BYTES = 8 * 1024 * 1024

export interface CropPixels {
  x: number
  y: number
  width: number
  height: number
}

export function isAllowedAvatarMime(type: string): type is AvatarMimeType {
  return (AVATAR_MIME_TYPES as readonly string[]).includes(type)
}

/** 回傳錯誤訊息；合法回 null。 */
export function validateAvatarFile(file: Pick<File, 'type' | 'size' | 'name'>): string | null {
  if (!isAllowedAvatarMime(file.type)) {
    const name = file.name.toLowerCase()
    if (name.endsWith('.gif')) return '不支援 GIF，請選擇 JPG、PNG 或 WebP 圖片。'
    if (name.endsWith('.svg') || file.type === 'image/svg+xml') return '不支援 SVG，請選擇 JPG、PNG 或 WebP 圖片。'
    return '只支援 JPG、PNG 或 WebP 圖片。'
  }
  if (file.size <= 0) return '這個檔案是空的，請重新選擇圖片。'
  if (file.size > MAX_AVATAR_SOURCE_BYTES) return '原始圖片超過 8 MB，請先壓縮或選擇較小的圖片。'
  return null
}

/** 把任意尺寸圖片依 crop 區域輸出成 256×256 JPEG；透明背景填白。 */
export function getCroppedAvatarDataUrl(
  imageSrc: string,
  crop: CropPixels,
  outputSize = AVATAR_OUTPUT_SIZE,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = outputSize
        canvas.height = outputSize
        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('瀏覽器不支援圖片裁切。'))
          return
        }
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, outputSize, outputSize)
        context.drawImage(
          image,
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          0,
          0,
          outputSize,
          outputSize,
        )
        resolve(canvas.toDataURL('image/jpeg', 0.9))
      } catch {
        reject(new Error('裁切圖片失敗，請重新選擇圖片。'))
      }
    }
    image.onerror = () => reject(new Error('無法讀取這張圖片，請改用 JPG、PNG 或 WebP。'))
    image.src = imageSrc
  })
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('無法讀取圖片檔案。'))
    }
    reader.onerror = () => reject(new Error('無法讀取圖片檔案。'))
    reader.readAsDataURL(file)
  })
}
