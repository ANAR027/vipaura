import React, { useEffect, useState } from 'react';
import { FileWarning, Loader2 } from 'lucide-react';
import {
  archiveLegacyUrlToVault,
  getCachedKycDocument,
  isKycVaultMarkerUrl,
  loadKycDocumentFromVault,
  type KycDocKey,
  type KycVaultCollection,
} from '../lib/kycDocumentVault';

interface KycDocumentImageProps {
  collectionName: KycVaultCollection;
  userId: string;
  docKey: KycDocKey;
  fallbackUrl?: string;
  alt: string;
  className?: string;
  /** When true (admin view), automatically archives still-accessible legacy server URLs into Firestore vault. */
  autoArchiveIfLegacy?: boolean;
  onResolvedSrc?: (src: string) => void;
}

export const KycDocumentImage: React.FC<KycDocumentImageProps> = ({
  collectionName,
  userId,
  docKey,
  fallbackUrl = '',
  alt,
  className = 'w-full h-full object-cover',
  autoArchiveIfLegacy = false,
  onResolvedSrc,
}) => {
  const usableFallback =
    fallbackUrl && !isKycVaultMarkerUrl(fallbackUrl) ? fallbackUrl : '';

  const [resolvedSrc, setResolvedSrc] = useState<string>(() => {
    const cached = getCachedKycDocument(collectionName, userId, docKey);
    return cached || '';
  });
  const [vaultChecked, setVaultChecked] = useState<boolean>(() =>
    Boolean(getCachedKycDocument(collectionName, userId, docKey))
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setImgFailed(false);

    const cached = getCachedKycDocument(collectionName, userId, docKey);
    if (cached) {
      setResolvedSrc(cached);
      setVaultChecked(true);
      onResolvedSrc?.(cached);
      return () => {
        cancelled = true;
      };
    }

    setResolvedSrc('');
    setVaultChecked(false);

    void loadKycDocumentFromVault(collectionName, userId, docKey).then(
      (dataUrl) => {
        if (cancelled) return;
        if (dataUrl) {
          setResolvedSrc(dataUrl);
          setVaultChecked(true);
          onResolvedSrc?.(dataUrl);
          return;
        }
        setVaultChecked(true);
        if (usableFallback) {
          setResolvedSrc(usableFallback);
          onResolvedSrc?.(usableFallback);
          if (autoArchiveIfLegacy) {
            void archiveLegacyUrlToVault(
              collectionName,
              userId,
              docKey,
              usableFallback
            ).then((archived) => {
              if (!cancelled && archived) {
                setResolvedSrc(archived);
                onResolvedSrc?.(archived);
              }
            });
          }
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [collectionName, userId, docKey, usableFallback, autoArchiveIfLegacy]);

  if (!vaultChecked) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-400">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  if (!resolvedSrc || imgFailed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center bg-zinc-950 text-zinc-400">
        <FileWarning className="w-5 h-5 text-amber-400/80 shrink-0" />
        <span className="text-[10px] leading-tight">
          Sənəd şəkli mövcud deyil
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      onError={() => {
        if (resolvedSrc === usableFallback && resolvedSrc !== '') {
          setImgFailed(true);
        } else if (usableFallback && resolvedSrc !== usableFallback) {
          setResolvedSrc(usableFallback);
        } else {
          setImgFailed(true);
        }
      }}
    />
  );
};
