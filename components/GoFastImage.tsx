"use client";

import { gofastImageUrl } from "@/lib/gofast-image-url";
import type { GofastImageSizeName } from "@/lib/gofast-public-images/image-sizes";

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string | null | undefined;
  size?: GofastImageSizeName | string | null;
  emptyClassName?: string;
};

export function GoFastImage({
  src,
  size,
  alt = "",
  className,
  emptyClassName,
  ...rest
}: Props) {
  const resolved = gofastImageUrl(src, size);
  if (!resolved) {
    return (
      <div
        role="img"
        aria-label={alt || "No image"}
        className={emptyClassName ?? `bg-gray-100 ${className ?? ""}`}
      />
    );
  }
  return <img src={resolved} alt={alt} className={className} {...rest} />;
}