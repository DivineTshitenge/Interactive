import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "sm";

const sizes: Record<Size, string> = {
  md: "min-h-12 gap-2 rounded-full px-6 text-sm font-bold",
  sm: "min-h-10 gap-1.5 rounded-xl px-3.5 text-sm font-semibold",
};

const variants: Record<Variant, string> = {
  danger: "bg-red-500/90 text-white hover:bg-red-500",
  primary: "bg-ember text-ink-950 shadow-[0_8px_30px_-8px_rgb(236_127_50/0.6)] hover:brightness-110",
  secondary: "glass text-cream-50 hover:bg-white/10",
  ghost: "text-cream-300 hover:text-cream-50 hover:bg-white/5",
};

function buttonClass(variant: Variant, className?: string, size: Size = "md") {
  return cn(
    "inline-flex items-center justify-center transition duration-200 active:scale-[0.97]",
    sizes[size],
    "disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:active:scale-100",
    variants[variant],
    className,
  );
}

type Style = { variant?: Variant; size?: Size };

export function Button({ variant = "primary", size, className, type = "button", ...props }: ComponentProps<"button"> & Style) {
  return <button type={type} className={buttonClass(variant, className, size)} {...props} />;
}

export function ButtonLink({ variant = "primary", size, className, ...props }: ComponentProps<typeof Link> & Style) {
  return <Link className={buttonClass(variant, className, size)} {...props} />;
}
