import * as React from "react"
import { cn } from "@/lib/utils"

type TypographyProps<T extends React.ElementType = "p"> = React.ComponentProps<T> & {
  as?: React.ElementType
}

function createTypography<T extends React.ElementType>(
  defaultTag: T,
  defaultClassName: string,
  slot: string,
) {
  return function TypographyComponent({
    as,
    className,
    ...props
  }: TypographyProps<T>) {
    const Component = (as ?? defaultTag) as React.ElementType
    return (
      <Component
        data-slot={slot}
        className={cn(defaultClassName, className)}
        {...props}
      />
    )
  }
}

const DisplayBase = createTypography("h1", "text-display text-balance text-foreground", "typography-display")
const H1Base = createTypography("h1", "text-h1 text-balance text-foreground", "typography-h1")
const H2Base = createTypography("h2", "text-h2 text-balance text-foreground", "typography-h2")
const H3Base = createTypography("h3", "text-h3 text-foreground", "typography-h3")
const H4Base = createTypography("h4", "text-h4 text-foreground", "typography-h4")
const LeadBase = createTypography("p", "text-lead text-muted-foreground", "typography-lead")
const ParagraphBase = createTypography("p", "text-body text-foreground", "typography-paragraph")
const SmallBase = createTypography("p", "text-small text-foreground", "typography-small")
const MutedBase = createTypography("p", "text-body text-muted-foreground", "typography-muted")
const CaptionBase = createTypography("p", "text-caption text-muted-foreground", "typography-caption")
const OverlineBase = createTypography(
  "p",
  "text-overline text-muted-foreground uppercase",
  "typography-overline",
)
const CodeBase = createTypography(
  "code",
  "rounded bg-muted px-1.5 py-0.5 font-mono text-caption text-foreground",
  "typography-code",
)
const NumericBase = createTypography("span", "numeric tabular-nums", "typography-numeric")

export function Display(props: TypographyProps<"h1">) {
  return <DisplayBase {...props} />
}
export function H1(props: TypographyProps<"h1">) {
  return <H1Base {...props} />
}
export function H2(props: TypographyProps<"h2">) {
  return <H2Base {...props} />
}
export function H3(props: TypographyProps<"h3">) {
  return <H3Base {...props} />
}
export function H4(props: TypographyProps<"h4">) {
  return <H4Base {...props} />
}
export function Lead(props: TypographyProps<"p">) {
  return <LeadBase {...props} />
}
export function Paragraph(props: TypographyProps<"p">) {
  return <ParagraphBase {...props} />
}
export function Small(props: TypographyProps<"p">) {
  return <SmallBase {...props} />
}
export function Muted(props: TypographyProps<"p">) {
  return <MutedBase {...props} />
}
export function Caption(props: TypographyProps<"p">) {
  return <CaptionBase {...props} />
}
export function Overline(props: TypographyProps<"p">) {
  return <OverlineBase {...props} />
}
export function Code(props: TypographyProps<"code">) {
  return <CodeBase {...props} />
}
export function Numeric(props: TypographyProps<"span">) {
  return <NumericBase {...props} />
}
