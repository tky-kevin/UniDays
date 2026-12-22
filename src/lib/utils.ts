import { createCn } from "cn/config"

/**
 * 全站 class 合併器。`cn` 的預設表不認得自訂語意字級（`text-h1`、`text-body`…），
 * 會把它們誤判成文字顏色而與 `text-foreground`／`text-muted-foreground` 互相覆蓋。
 * 這裡把 docs/design/typography.md 的層級註冊進 font-size class group。
 */
const TYPOGRAPHY_SCALE = [
  "display",
  "h1",
  "h2",
  "h3",
  "h4",
  "lead",
  "body",
  "small",
  "caption",
  "overline",
  "logo",
]

export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: TYPOGRAPHY_SCALE }],
    },
  },
})
