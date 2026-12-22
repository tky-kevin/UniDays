# 字體層級系統（Typography）

全站共用一組語意化字體層級，定義於 `src/design-system/tokens.css`，並由 `src/index.css` 的 Tailwind `@utility` 產生對應的 `text-*` class。新元件一律使用語意 class 或 `src/components/ui/typography.tsx` 的元件，不再自行寫 `text-[10px]`、`text-[28px]` 等臨時字級。

## 層級

| Class | 元件 | 大小／行高 | 字重 | 字距 | 用途 |
| --- | --- | --- | --- | --- | --- |
| `text-display` | `Display` | 36px／40px | 700 | -0.03em | 首頁主視覺或大型焦點數字 |
| `text-h1` | `H1` | 28px／34px | 600 | -0.025em | 頁面標題（`PageIntro`） |
| `text-h2` | `H2` | 22px／28px | 600 | -0.02em | 大型區塊標題、焦點統計 |
| `text-h3` | `H3` | 18px／24px | 600 | -0.015em | 對話框、卡片群組標題 |
| `text-h4` | `H4` | 16px／22px | 600 | -0.01em | 小節、卡片標題、表單區塊 |
| `text-lead` | `Lead` | 16px／26px | 400 | 0 | 引導說明文字 |
| `text-body` | `Paragraph`、`Muted` | 14px／22px | 400 | 0 | 一般內文與控制項文字 |
| `text-small` | `Small` | 13px／20px | 400 | 0 | 次要資訊、緊湊列表 |
| `text-caption` | `Caption` | 12px／18px | 400 | 0 | 說明、時間、表單提示 |
| `text-overline` | `Overline` | 11px／16px | 500 | 0.06em | 分類小標、緊湊資料標籤 |
| `text-logo` | — | 28px／1 | 700 | -0.045em | `UniDays` 字標（Space Grotesk） |
| `numeric` | `Numeric` | 繼承 | 繼承 | — | 數據與成績，搭配 tabular-nums |

## 字體

- 介面主字體：`Geist Variable`（`@fontsource-variable/geist`）。
- 字標：`Space Grotesk Variable`（`@fontsource-variable/space-grotesk`）。
- 中文 fallback：`Microsoft JhengHei`、`PingFang TC` 與系統 sans-serif，不另外下載大型中文字型。

## 使用規則

1. 標題使用對應層級元件（`H1`–`H4`）；不要用 `div` 加 `text-2xl font-semibold` 自組標題。
2. 說明文字用 `Muted` 或 `text-body text-muted-foreground`；小字用 `Caption`，不要再寫 `text-[10px]`、`text-[11px]`。
3. 按鈕、輸入框等 shadcn 元件內建 `text-sm`；應用層不要再覆寫成其他字級，除非是緊湊版位（使用 `text-caption`／`text-overline`）。
4. 數字、學分、成績與序號加上 `numeric`（`font-variant-numeric: tabular-nums`）。
5. 特殊版面（課表格子、圖表標籤）只能使用 `text-caption` 或 `text-overline`，不得另創大小。
6. 新增任意字級會讓 `src/components/layout/typography.test.ts` 失敗；請先確認是否應新增正式層級 token。

## 遷移對照

| 舊寫法 | 新寫法 |
| --- | --- |
| `text-[28px]`、`text-2xl font-semibold`（頁標） | `text-h1`／`H1` |
| `text-2xl font-semibold`（區塊） | `text-h2`／`H2` |
| `text-lg font-semibold` | `text-h3`／`H3` |
| `text-base font-semibold` | `text-h4`／`H4` |
| `text-sm` | `text-body` |
| `text-xs` | `text-caption` |
| `text-[10px]`、`text-[11px]` | `text-caption`（內文）或 `text-overline`（標籤） |
