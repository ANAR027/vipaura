import React, { useState } from 'react';
import { Check, Loader2, Lock, X } from 'lucide-react';
import type { FollowRequest } from '../types';
import { UserAvatar } from './MediaRenderer';

interface FollowRequestsModalProps {
  requests: FollowRequest[];
  onClose: () => void;
  onAccept: (requesterId: string) => Promise<void>;
  onDecline: (requesterId: string) => Promise<void>;
  onSelectUser?: (uid: string) => void;
}

export const FollowRequestsModal: React.FC<FollowRequestsModalProps> = ({
  requests,
  onClose,
  onAccept,
  onDecline,
  onSelectUser,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleAction = async (
    requesterId: string,
    action: 'accept' | 'decline'
  ) => {
    setBusyId(requesterId);
    setErrorMsg('');
    try {
      if (action === 'accept') {
        await onAccept(requesterId);
      } else {
        await onDecline(requesterId);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Əməliyyat yerinə yetirilmədi.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#0095F6] shrink-0" />
            <h3 className="text-[15px] font-bold text-zinc-950 dark:text-zinc-50 truncate">
              İzləmə istəkləri ({requests.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-500">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-900">
          {requests.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-full border border-zinc-200 dark:border-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
                <Lock className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Gözləyən izləmə istəyi yoxdur
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Kimsə özəl hesabınızı izləmək istədikdə burada görünəcək.
              </p>
            </div>
          ) : (
            requests.map((req) => {
              const isBusy = busyId === req.requesterId;
              return (
                <div
                  key={req.requesterId}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUser?.(req.requesterId);
                      onClose();
                    }}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <UserAvatar
                      src={req.requesterAvatarUrl}
                      name={req.requesterDisplayName}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                        {req.requesterDisplayName}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        @{req.requesterUsername}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(req.requesterId, 'accept')}
                      className="px-3 py-1.5 rounded-lg bg-[#0095F6] hover:bg-[#0081D6] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Təsdiqlə</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(req.requesterId, 'decline')}
                      className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-60 text-zinc-800 dark:text-zinc-200 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Sil
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
