import { useCallback, useEffect, useState } from 'react'
import Cropper from 'react-easy-crop'
import type { Area } from 'react-easy-crop'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Slider } from '@/components/ui/slider'
import { Caption, H4, Muted } from '@/components/ui/typography'
import { AVATAR_OUTPUT_SIZE, getCroppedAvatarDataUrl } from './cropImage'
import type { CropPixels } from './cropImage'

export interface AvatarCropDialogProps {
  open: boolean
  imageSrc: string
  onCancel: () => void
  /** 套用裁切；回傳 Promise 時 dialog 會等待完成，失敗顯示錯誤並保留裁切畫面。 */
  onConfirm: (dataUrl: string) => Promise<void> | void
  /** 測試可注入替代裁切函式。 */
  cropFn?: (imageSrc: string, crop: CropPixels, outputSize?: number) => Promise<string>
}

/**
 * 頭像裁切對話框：1:1 圓形預覽 + 縮放滑桿；按下「套用頭像」才輸出 256×256 JPEG。
 * 選檔後先進來這裡，尚未上傳任何資料。
 */
export function AvatarCropDialog({
  open,
  imageSrc,
  onCancel,
  onConfirm,
  cropFn = getCroppedAvatarDataUrl,
}: AvatarCropDialogProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<CropPixels | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setArea(null)
    setBusy(false)
    setError(null)
  }, [open, imageSrc])

  const onCropComplete = useCallback((_croppedArea: Area, croppedAreaPixels: Area) => {
    setArea({
      x: croppedAreaPixels.x,
      y: croppedAreaPixels.y,
      width: croppedAreaPixels.width,
      height: croppedAreaPixels.height,
    })
  }, [])

  async function apply() {
    if (busy) return
    // jsdom／尚未完成量測時沒有 area；正常瀏覽器 Cropper 掛載後會立刻回呼。
    const cropPixels = area ?? { x: 0, y: 0, width: AVATAR_OUTPUT_SIZE, height: AVATAR_OUTPUT_SIZE }
    setBusy(true)
    setError(null)
    try {
      const dataUrl = await cropFn(imageSrc, cropPixels, AVATAR_OUTPUT_SIZE)
      await onConfirm(dataUrl)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '頭像處理失敗，請再試一次。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel()
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>裁切頭像</DialogTitle>
          <DialogDescription>拖曳調整位置、拉動滑桿縮放；頭像會置中裁成圓形並輸出 256×256。</DialogDescription>
        </DialogHeader>

        <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
          <div className="relative mx-auto aspect-square w-full max-w-[min(22rem,45svh)] overflow-hidden rounded-full bg-muted">
            {open && imageSrc ? (
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <H4 as="h3">縮放</H4>
              <Caption className="numeric">{zoom.toFixed(2)}×</Caption>
            </div>
            <Slider
              aria-label="頭像縮放"
              min={1}
              max={3}
              step={0.01}
              value={[zoom]}
              onValueChange={(values) => {
                const next = Array.isArray(values) ? values[0] : values
                if (typeof next === 'number') setZoom(next)
              }}
            />
            <Muted>輸出尺寸 {AVATAR_OUTPUT_SIZE}×{AVATAR_OUTPUT_SIZE}，上傳前不會更動你的頭像。</Muted>
          </div>
        </div>

        {error ? (
          <Alert tone="danger" title="無法套用頭像">
            {error}
          </Alert>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            取消
          </Button>
          <Button type="button" disabled={busy} onClick={() => void apply()}>
            {busy ? '處理中…' : '套用頭像'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
