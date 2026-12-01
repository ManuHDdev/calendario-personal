import type { ReactNode } from 'react';
import { amazonUrl } from '../lib/amazon';

/** ASIN that opens the Amazon.es product page in a new tab; plain text when the ASIN is malformed. */
export default function AsinLink({
  asin,
  className,
  children,
}: {
  asin: string;
  className?: string;
  children?: ReactNode;
}) {
  const href = amazonUrl(asin);
  if (!href) return <span className={className}>{children ?? asin}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className={className ?? 'asin-link'}
      title="Ver en Amazon.es"
      onClick={(e) => e.stopPropagation()}
    >
      {children ?? asin}
    </a>
  );
}
