import React from 'react';
import { BadgeCheck } from 'lucide-react';

interface BusinessVerifiedBadgeProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  businessName?: string;
}

const SIZE_CLASSES: Record<NonNullable<BusinessVerifiedBadgeProps['size']>, string> = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-[18px] w-[18px]',
};

/**
 * TikTok-style gold Verified Business badge.
 */
export const BusinessVerifiedBadge: React.FC<BusinessVerifiedBadgeProps> = ({
  size = 'md',
  className = '',
  businessName,
}) => {
  const label = businessName
    ? `Doğrulanmış Biznes — ${businessName}`
    : 'Doğrulanmış Biznes';
  return (
    <BadgeCheck
      className={`shrink-0 fill-amber-400 text-[#0B0E14] drop-shadow-[0_0_6px_rgba(251,191,36,0.45)] ${SIZE_CLASSES[size]} ${className}`}
      aria-label={label}
    />
  );
};
