'use client';

import Image, { type ImageProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';

type FallbackImageProps = Omit<ImageProps, 'src'> & { src: string; fallbackSrc?: string };

const DRIVE_HOST = /^https:\/\/(drive\.google\.com|[a-z0-9-]+\.googleusercontent\.com)\//;

export default function FallbackImage({ src, fallbackSrc, alt, ...rest }: FallbackImageProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const ref = useRef<HTMLImageElement>(null);
  const useFallback = !!fallbackSrc && (!src || failedSrc === src);
  const current = useFallback ? fallbackSrc : src;

  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setFailedSrc(src);
  }, [src]);

  return (
    <Image
      {...rest}
      alt={alt}
      ref={ref}
      src={current}
      unoptimized={rest.unoptimized || (!useFallback && DRIVE_HOST.test(src))}
      onError={() => setFailedSrc(src)}
    />
  );
}
