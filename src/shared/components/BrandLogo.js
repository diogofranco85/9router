"use client";

import { cn } from "@/shared/utils/cn";

/**
 * Frani IA brand mark from /public/logo.png.
 * variant:
 *  - auto  → logo.png in light theme, logo-dark.png when html.dark
 *  - light → always black wordmark (logo.png)
 *  - dark  → always white wordmark (logo-dark.png) — use on dark surfaces
 */
export default function BrandLogo({
  className,
  imgClassName,
  alt = "Frani IA",
  priority = false,
  height = 32,
  variant = "auto",
}) {
  const style = height ? { height, width: "auto" } : undefined;
  const loading = priority ? "eager" : "lazy";
  const common = cn("object-contain", imgClassName);

  if (variant === "light") {
    return (
      <span className={cn("inline-flex items-center", className)}>
        <img src="/logo.png" alt={alt} height={height} style={style} className={common} decoding="async" loading={loading} />
      </span>
    );
  }

  if (variant === "dark") {
    return (
      <span className={cn("inline-flex items-center", className)}>
        <img src="/logo-dark.png" alt={alt} height={height} style={style} className={common} decoding="async" loading={loading} />
      </span>
    );
  }

  return (
    <span className={cn("relative inline-flex items-center", className)}>
      <img
        src="/logo.png"
        alt={alt}
        height={height}
        style={style}
        className={cn("block dark:hidden", common)}
        decoding="async"
        loading={loading}
      />
      <img
        src="/logo-dark.png"
        alt={alt}
        height={height}
        style={style}
        className={cn("hidden dark:block", common)}
        decoding="async"
        loading={loading}
      />
    </span>
  );
}
