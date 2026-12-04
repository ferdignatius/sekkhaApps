import type { ComponentProps } from "react"
import { DropdownMenuItem as ShadcnDropdownMenuItem } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function DropdownMenuItem({
  className,
  ...props
}: ComponentProps<typeof ShadcnDropdownMenuItem>) {
  return (
    <ShadcnDropdownMenuItem
      className={cn("min-h-11 text-base", className)}
      {...props}
    />
  )
}
