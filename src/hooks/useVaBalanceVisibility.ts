import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'vipaura_va_balance_hidden';
const SYNC_EVENT = 'vipaura:va-balance-visibility';

function readInitialHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function useVaBalanceVisibility(): {
  balanceHidden: boolean;
  toggleBalanceHidden: () => void;
} {
  const [balanceHidden, setBalanceHidden] = useState<boolean>(readInitialHidden);

  useEffect(() => {
    const handleSync = () => {
      setBalanceHidden(readInitialHidden());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setBalanceHidden(e.newValue === '1');
      }
    };
    window.addEventListener(SYNC_EVENT, handleSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SYNC_EVENT, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const toggleBalanceHidden = useCallback(() => {
    const next = !readInitialHidden();
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    setBalanceHidden(next);
    window.dispatchEvent(new Event(SYNC_EVENT));
  }, []);

  return { balanceHidden, toggleBalanceHidden };
}
