import React, { useState } from 'react';

type Props = React.ImgHTMLAttributes<HTMLImageElement> & { fallback?: React.ReactNode };

export function StoreImage({ src, alt, fallback, className, ...props }: Props) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) {
    return <span aria-hidden="true" className={className + ' grid place-items-center bg-red-50 text-red-700 dark:bg-stone-800 dark:text-red-300'}>
      {fallback ?? <svg viewBox="0 0 24 24" className="w-2/3 h-2/3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M5 8h14l1 13H4L5 8ZM9 10V6a3 3 0 0 1 6 0v4"/>
      </svg>}
    </span>;
  }
  return <img {...props} src={src} alt={alt} className={className} onError={() => setFailed(src)} />;
}
