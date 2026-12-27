import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Lock, Search, UserCheck, UserPlus, Users, X } from 'lucide-react';
import {
  fetchUserFollowers,
  fetchUserFollowing,
} from '../lib/forsajService';
import { formatCompactCount } from '../lib/validation';
import type { UserProfile } from '../types';
import { UserAvatar } from './MediaRenderer';

export type FollowModalTab = 'followers' | 'following';

interface FollowListModalProps {
  profile: UserProfile;
  initialTab: FollowModalTab;
  isAuthenticated: boolean;
  currentUserId?: string;
  followingIds: Set<string>;
  knownProfiles: UserProfile[];
  onClose: () => void;
  onSelectAuthor: (uid: string) => void;
  onToggleFollow: (targetUid: string) => Promise<void> | void;
  onRequireAuth: () => void;
}

export function FollowListModal({
  profile,
  initialTab,
  isAuthenticated,
  currentUserId,
  followingIds,
  knownProfiles,
  onClose,
  onSelectAuthor,
  onToggleFollow,
  onRequireAuth,
}: FollowListModalProps) {
  const [activeTab, setActiveTab] = useState<FollowModalTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [followers, setFollowers] = useState<UserProfile[]>([]);
  const [following, setFollowing] = useState<UserProfile[]>([]);
  const [loadedFollowers, setLoadedFollowers] = useState(false);
  const [loadedFollowing, setLoadedFollowing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const isDemoProfile = profile.uid.startsWith('demo_');
  const isOwner = Boolean(currentUserId && currentUserId === profile.uid);
  const isPrivateLocked =
    Boolean(profile.isPrivateAccount) &&
    !isOwner &&
    !followingIds.has(profile.uid);
  const isFollowersHidden = profile.showFollowers === false || isPrivateLocked;
  const isFollowingHidden = profile.showFollowing === false || isPrivateLocked;
  const canViewActiveTab =
    isOwner || (activeTab === 'followers' ? !isFollowersHidden : !isFollowingHidden);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setFollowers([]);
    setFollowing([]);
    setLoadedFollowers(false);
    setLoadedFollowing(false);
    setSearchQuery('');
    setErrorMsg('');
  }, [profile.uid]);

  useEffect(() => {
    if (!isAuthenticated || isDemoProfile || !canViewActiveTab) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        if (activeTab === 'followers' && !loadedFollowers) {
          const list = await fetchUserFollowers(profile.uid, knownProfiles);
          if (!cancelled) {
            setFollowers(list);
            setLoadedFollowers(true);
          }
        } else if (activeTab === 'following' && !loadedFollowing) {
          const list = await fetchUserFollowing(profile.uid, knownProfiles);
          if (!cancelled) {
            setFollowing(list);
            setLoadedFollowing(true);
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('Siyahı yüklənərkən xəta baş verdi. Yenidən cəhd edin.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    isAuthenticated,
    isDemoProfile,
    canViewActiveTab,
    profile.uid,
    loadedFollowers,
    loadedFollowing,
    knownProfiles,
  ]);

  const activeList = activeTab === 'followers' ? followers : following;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeList;
    return activeList.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
    );
  }, [activeList, searchQuery]);

  const handleFollowAction = async (targetUid: string) => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (busyUid === targetUid) return;
    setBusyUid(targetUid);
    try {
      await onToggleFollow(targetUid);
      if (profile.uid === currentUserId && activeTab === 'following') {
        setLoadedFollowing(false);
      }
    } finally {
      setBusyUid(null);
    }
  };

  const followersDisplayCount =
    loadedFollowers && !isDemoProfile
      ? Math.max(followers.length, profile.followersCount)
      : profile.followersCount;
  const followingDisplayCount =
    loadedFollowing && !isDemoProfile ? following.length : profile.followingCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[82vh] sm:h-[580px] rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Grabber (mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="w-9" />
          <div className="text-center min-w-0">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
              @{profile.username}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instagram-style Tabs */}
        <div className="grid grid-cols-2 border-b border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('followers')}
            className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer tabular-nums inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'followers'
                ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            {isFollowersHidden && <Lock className="w-3 h-3 shrink-0" />}
            <span>{formatCompactCount(followersDisplayCount)} İzləyici</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer tabular-nums inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'following'
                ? 'border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            {isFollowingHidden && <Lock className="w-3 h-3 shrink-0" />}
            <span>{followingDisplayCount} İzlənilən</span>
          </button>
        </div>

        {/* Body */}
        {!isAuthenticated ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
              <Users className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                Siyahını görmək üçün daxil olun
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs leading-relaxed">
                Bu hesabın kimləri izlədiyini və izləyicilərini görmək üçün VipAura hesabınıza daxil olun.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
              className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold cursor-pointer"
            >
              Daxil ol və ya qeydiyyat
            </button>
          </div>
        ) : isDemoProfile ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Demo hesab siyahısı
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs leading-relaxed">
              Canlı izləyici və izlənilən siyahısı yalnız qeydiyyatdan keçmiş istifadəçi hesablarında göstərilir.
            </p>
          </div>
        ) : !canViewActiveTab ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
              <Lock className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {activeTab === 'followers'
                ? 'İzləyicilər siyahısı gizlidir'
                : 'İzlənilənlər siyahısı gizlidir'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs leading-relaxed">
              @{profile.username}{' '}
              {activeTab === 'followers'
                ? 'izləyicilər siyahısını gizlilik parametrlərində bağlayıb.'
                : 'izlədiyi hesablar siyahısını gizlilik parametrlərində bağlayıb.'}
            </p>
          </div>
        ) : (
          <>
            {isOwner &&
              ((activeTab === 'followers' && isFollowersHidden) ||
                (activeTab === 'following' && isFollowingHidden)) && (
                <div className="mx-3 mt-3 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#0095F6] shrink-0" />
                  <span>Bu siyahı gizlidir — yalnız siz görürsünüz.</span>
                </div>
              )}
            {/* Search Box */}
            <div className="p-3 border-b border-zinc-100 dark:border-zinc-900">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Axtar..."
                  className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto px-3 py-2">
              {loading && activeList.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-xs">Yüklənir...</span>
                </div>
              ) : errorMsg ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <p className="text-xs text-rose-500">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTab === 'followers') setLoadedFollowers(false);
                      else setLoadedFollowing(false);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
                  >
                    Yenidən yoxla
                  </button>
                </div>
              ) : filteredList.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-zinc-500 dark:text-zinc-400">
                  <Users className="w-8 h-8 opacity-60" />
                  <p className="text-xs font-medium">
                    {searchQuery.trim()
                      ? 'Axtarışa uyğun istifadəçi tapılmadı.'
                      : activeTab === 'followers'
                        ? 'Hələ izləyici yoxdur.'
                        : 'Hələ heç kimi izləmir.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredList.map((u) => {
                    const isSelf = currentUserId === u.uid;
                    const isFollowingThisUser = followingIds.has(u.uid);
                    const isBusy = busyUid === u.uid;
                    return (
                      <div
                        key={u.uid}
                        className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900/70 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAuthor(u.uid);
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <UserAvatar
                            src={u.avatarUrl}
                            name={u.displayName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                              {u.username}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                              {u.displayName}
                            </div>
                          </div>
                        </button>

                        {isSelf ? (
                          <span className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                            Sən
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleFollowAction(u.uid)}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                              isFollowingThisUser
                                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                                : 'bg-sky-500 hover:bg-sky-600 text-white'
                            }`}
                          >
                            {isFollowingThisUser ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                İzlənilir
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" />
                                İzlə
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
