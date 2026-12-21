import { describe, expect, it } from "vitest"
import { cn } from "./utils"

describe("cn 自訂字體層級", () => {
  it("語意字級不會被文字顏色 class 覆蓋", () => {
    expect(cn("text-h1 text-balance text-foreground")).toBe("text-h1 text-balance text-foreground")
    expect(cn("font-heading text-h3 text-foreground")).toBe("font-heading text-h3 text-foreground")
    expect(cn("text-body text-muted-foreground")).toBe("text-body text-muted-foreground")
    expect(cn("text-caption text-destructive")).toBe("text-caption text-destructive")
    expect(cn("font-heading text-h4 group-data-[size=sm]/card:text-body", "text-success")).toBe(
      "font-heading text-h4 group-data-[size=sm]/card:text-body text-success",
    )
  })

  it("同一字級群組仍會由後面的 class 覆蓋，響應式修飾詞各自保留", () => {
    expect(cn("text-body", "text-caption")).toBe("text-caption")
    expect(cn("text-h2", "sm:text-h1")).toBe("text-h2 sm:text-h1")
    expect(cn("text-h1", "leading-snug")).toBe("text-h1 leading-snug")
  })
})
