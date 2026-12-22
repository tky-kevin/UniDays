# UniDays Design System

這個目錄是整個 app 共用的設計資產層。元件（`src/components/ui`）由 shadcn CLI 產生；這裡只放「設計決策」與「動畫原語」，不重複打造 UI 元件。

## 檔案

- `tokens.css`
  載入於 `src/index.css` 最上方。定義：
  - 中性基底色（黑白灰）與深／淺模式
  - 低飽和 Morandi 圖表色 `--chart-1..5` 與語意色 `--success / --warning / --info`
  - 表面層級 `--surface-header / --surface-floating / --surface-inset / --surface-nested`
  - 陰影尺度 `--shadow-*`、動畫時間 `--dur-*`、緩動曲線 `--ease-*`、捲軸 `--scrollbar-*`
  - 共用 utility：`.app-header`（與 main 同底色＋模糊＋暈影）、`.app-tabbar-floating`（漂浮膠囊）、`.glass`、`.surface-inset`、`.card-header-tinted`、`.numeric`、`.pattern-grid`、`.card-lift`、`.row-enter`、`.hide-scrollbar`、`.text-gradient`
  - 全域細捲軸（WebKit 圓角滑塊、Firefox 標準 `scrollbar-width: thin`）與巢狀 Card 內凹規則
  - keyframes 與 `prefers-reduced-motion` 降級

- `theme.ts`
  淺／深模式的共用狀態：`localStorage`（key：`unidays-theme`）儲存選擇，`initTheme()` 於啟動時套用 `html.dark` 與 `color-scheme`。

- `ui/card.tsx`、`ui/dialog.tsx` 等 shadcn 元件只使用語意 token：
  - Card 用 `shadow-card`（映射 `--shadow-sm`）＋ `ring-foreground/10`
  - Dialog 用 `shadow-overlay`（映射 `--shadow-lg`）
  - 不要在各頁重複寫 `shadow-[...]`、`bg-muted/25` 等零散樣式；新增共用外觀請先加進 `tokens.css`。

- `animations.ts`
  Framer Motion 的 variants / transitions：
  - 進場：`fadeIn / fadeUp / fadeDown / slideInRight / scaleIn / popIn / tabPanel`
  - 編排：`staggerContainer() / staggerItem / staggerRow`
  - 數據：`chartReveal / ringReveal()`
  - 互動：`pressable / cardHover / iconHover`

- `motion.tsx`
  可直接使用的元件：
  - `Reveal` — 滾動進入視區時淡入上移
  - `Stagger` / `StaggerItem` — 列表交錯進場；改變 `key` 可重新觸發
  - `PanelTransition` — 以 `triggerKey` 做面板交叉過場（Tab 切換）
  - `FadePresence` — 讓 condition 渲染也有進出場
  - `CountUp` — 數字從 0 遞增，支援小數、前後綴
  - `AnimatedProgress` — 包住 shadcn `Progress`，填滿動畫
  - `ProgressRing` — SVG 環形進度（可放任意 children 於中心）

## 使用範例

```tsx
import { Stagger, StaggerItem, CountUp, AnimatedProgress } from "@/design-system"

<Stagger stagger={0.06}>
  {items.map((item) => (
    <StaggerItem key={item.id}>
      <CountUp value={item.value} suffix="%" />
      <AnimatedProgress value={item.value} />
    </StaggerItem>
  ))}
</Stagger>
```

設計原則：先使用 shadcn 元件，再用這個設計系統包上動畫與色彩語意；不要把 UI 結構重新手刻在 feature 元件裡。
