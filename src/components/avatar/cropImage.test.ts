import { describe, expect, it } from 'vitest'
import { isAllowedAvatarMime, validateAvatarFile } from './cropImage'

function file(name: string, type: string, size = 100): Pick<File, 'type' | 'size' | 'name'> {
  return { name, type, size }
}

describe('validateAvatarFile', () => {
  it('接受 PNG／JPEG／WebP 且大小在限制內', () => {
    expect(validateAvatarFile(file('a.png', 'image/png'))).toBeNull()
    expect(validateAvatarFile(file('a.jpg', 'image/jpeg'))).toBeNull()
    expect(validateAvatarFile(file('a.webp', 'image/webp'))).toBeNull()
    expect(isAllowedAvatarMime('image/svg+xml')).toBe(false)
  })

  it('拒絕 SVG、GIF 與不支援的格式', () => {
    expect(validateAvatarFile(file('a.svg', 'image/svg+xml'))).toContain('不支援 SVG')
    expect(validateAvatarFile(file('a.gif', 'image/gif'))).toContain('不支援 GIF')
    expect(validateAvatarFile(file('a.heic', 'image/heic'))).toContain('只支援 JPG、PNG 或 WebP')
  })

  it('拒絕空檔案與超過 8 MB 的原圖', () => {
    expect(validateAvatarFile(file('a.png', 'image/png', 0))).toContain('空的')
    expect(validateAvatarFile(file('a.png', 'image/png', 8 * 1024 * 1024 + 1))).toContain('超過 8 MB')
  })
})
