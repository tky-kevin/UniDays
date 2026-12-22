import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)

// jsdom 沒有瀏覽器的觀察器與指標 API；framer-motion／Radix 在測試裡需要它們存在。
if (typeof window !== 'undefined') {
  class MockIntersectionObserver {
    readonly root = null
    readonly rootMargin = ''
    readonly thresholds: number[] = []
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords(): [] {
      return []
    }
  }
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const globals = globalThis as unknown as Record<string, unknown>
  globals.IntersectionObserver ??= MockIntersectionObserver
  globals.ResizeObserver ??= MockResizeObserver

  window.matchMedia ??= ((query: string) => ({
    // 測試環境關閉動畫：framer-motion 的 useReducedMotion 會據此走無動畫路徑，
    // 避免計時器讓 Testing Library 的互動等待超時。
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia

  Element.prototype.scrollIntoView ??= () => undefined
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
}
