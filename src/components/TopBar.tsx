import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Compass,
  Film,
  Home,
  ImagePlus,
  MessageCircle,
  Plus,
  PlusSquare,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { MediaType, NavView } from '../types';
import { formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import { useVaBalanceVisibility } from '../hooks/useVaBalanceVisibility';
import type { StudioCreationMode } from './StoryCameraStudio';

interface TopBarProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  onOpenCreate: (mode?: StudioCreationMode, mediaType?: MediaType) => void;
  onSignIn: () => void;
  isAuthenticated: boolean;
  signingIn?: boolean;
  unreadDmCount?: number;
  isAdmin?: boolean;
  pendingVerificationsCount?: number;
  onOpenAdminPanel?: () => void;
  vaBalance?: number;
  onOpenVaWallet?: () => void;
  onOpenUserSearch?: () => void;
}

const NAV_ITEMS: { id: NavView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'feed', label: 'Ana səhifə', icon: Home },
  { id: 'explore', label: 'Kəşf et', icon: Compass },
  { id: 'reels', label: 'Videolar', icon: Film },
  { id: 'messages', label: 'Mesajlar', icon: MessageCircle },
  { id: 'saved', label: 'Saxlananlar', icon: Bookmark },
  { id: 'profile', label: 'Profil', icon: User },
];

const CREATE_OPTIONS: {
  mode: StudioCreationMode;
  mediaType: MediaType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}[] = [
  {
    mode: 'post',
    mediaType: 'image',
    label: 'Foto / Video paylaş',
    desc: 'Əsas lentdə şəkil və ya video paylaş',
    icon: ImagePlus,
    accentClass: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40',
  },
  {
    mode: 'reels',
    mediaType: 'video',
    label: 'Reels videosu',
    desc: 'Qısa şaquli video çək və ya yüklə',
    icon: Film,
    accentClass: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40',
  },
  {
    mode: 'story',
    mediaType: 'image',
    label: 'Hekayə (Story)',
    desc: '24 saatlıq anını paylaş',
    icon: Sparkles,
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40',
  },
  {
    mode: 'canli',
    mediaType: 'video',
    label: 'Canlı aç',
    desc: 'İzləyicilərinlə canlı yayıma başla',
    icon: Radio,
    accentClass: 'text-pink-600 dark:text-pink-400 bg-pink-50 dark:bg-pink-950/40',
  },
];

export function TopBar({
  activeView,
  onNavigate,
  onOpenCreate,
  onSignIn,
  isAuthenticated,
  signingIn = false,
  unreadDmCount = 0,
  isAdmin = false,
  pendingVerificationsCount = 0,
  onOpenAdminPanel,
  vaBalance = 0,
  onOpenVaWallet,
  onOpenUserSearch,
}: TopBarProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const { balanceHidden } = useVaBalanceVisibility();
  const desktopMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        desktopMenuRef.current?.contains(target) ||
        mobileSheetRef.current?.contains(target) ||
        mobileTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setCreateMenuOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [createMenuOpen]);

  const handleSelectOption = (mode: StudioCreationMode, mediaType: MediaType) => {
    setCreateMenuOpen(false);
    onOpenCreate(mode, mediaType);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3.5 md:px-6 h-12 md:h-16 flex items-center justify-between gap-2 md:gap-6">
          {/* Zone 1: Single-element Brand Wordmark + Icon */}
          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="flex items-center gap-2.5 font-display text-xl md:text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-600 rounded-sm"
          >
            <img
              src="/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png"
              alt="VipAura loqosu"
              className="w-7 h-7 md:w-8 md:h-8 rounded-lg object-cover shrink-0"
            />
            <span>VipAura</span>
          </button>

          {/* Zone 2: Single-line Nav Links */}
          <nav className="hidden md:flex items-center gap-5">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'messages' && unreadDmCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-4 tabular-nums">
                      {unreadDmCount}
                    </span>
                  )}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[1px] h-0.5 bg-rose-600 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Search, Admin Panel & Instagram Create Menu Trigger / Sign In */}
          <div className="relative flex items-center gap-1.5 sm:gap-2 shrink-0" ref={desktopMenuRef}>
            {onOpenUserSearch && (
              <button
                type="button"
                onClick={onOpenUserSearch}
                aria-label="İstifadəçi axtar"
                title="İstifadəçi axtar"
                className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
            {isAuthenticated ? (
              <>
                {onOpenVaWallet && (
                  <button
                    type="button"
                    onClick={onOpenVaWallet}
                    aria-label="VA Balans"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-gradient-to-r from-violet-950/90 to-zinc-950 hover:from-violet-900 hover:to-zinc-900 text-amber-200 text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums shadow-sm"
                  >
                    <img
                      src={VA_COIN_LOGO_URL}
                      alt="VA"
                      className="w-4 h-4 md:w-5 md:h-5 rounded-full object-cover ring-1 ring-amber-400/80 shrink-0"
                    />
                    <span>{balanceHidden ? '••••' : formatVaAmount(vaBalance)}</span>
                    <span className="hidden sm:inline text-[10px] text-amber-400">VA</span>
                  </button>
                )}

                {isAdmin && onOpenAdminPanel && (
                  <button
                    type="button"
                    onClick={onOpenAdminPanel}
                    aria-label="VipAura Admin Panel"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 md:px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 text-xs md:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Admin</span>
                    {pendingVerificationsCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-bold leading-none">
                        {pendingVerificationsCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCreateMenuOpen((prev) => !prev)}
                  aria-expanded={createMenuOpen}
                  aria-haspopup="menu"
                  className="hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                >
                  <Plus className="w-4 h-4" />
                  <span>Paylaş</span>
                </button>

                {createMenuOpen && (
                  <div
                    role="menu"
                    className="hidden md:block absolute right-0 top-full mt-2 w-64 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl p-1.5 z-50"
                  >
                    {CREATE_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectOption(opt.mode, opt.mediaType)}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${opt.accentClass}`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {opt.desc}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-50 text-white dark:text-zinc-950 text-xs md:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                {signingIn ? 'Gözləyin...' : 'Daxil ol'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Instagram Create Bottom Sheet */}
      {createMenuOpen && isAuthenticated && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setCreateMenuOpen(false)}
        >
          <div
            ref={mobileSheetRef}
            className="w-full max-w-lg rounded-t-3xl border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto mb-1" />
            <div className="flex items-center justify-between px-1 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                Yarat
              </h2>
              <button
                type="button"
                onClick={() => setCreateMenuOpen(false)}
                aria-label="Bağla"
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 pt-1">
              {CREATE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => handleSelectOption(opt.mode, opt.mediaType)}
                    className="w-full flex items-center gap-3.5 px-3 py-3 rounded-2xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-900 active:scale-[0.99] transition-all cursor-pointer"
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${opt.accentClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        {opt.label}
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                        {opt.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-6 h-14 items-center">
          <button
            type="button"
            onClick={() => onNavigate('feed')}
            aria-label="Ana səhifə"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeView === 'feed'
                ? 'text-rose-600'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Əsas</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            aria-label="Kəşf et"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeView === 'explore'
                ? 'text-rose-600'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Kəşf</span>
          </button>
          <button
            ref={mobileTriggerRef}
            type="button"
            onClick={() =>
              isAuthenticated ? setCreateMenuOpen((prev) => !prev) : onSignIn()
            }
            aria-label="Paylaş"
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-rose-600 cursor-pointer"
          >
            <PlusSquare className="w-5 h-5" />
            <span className="text-[10px] font-semibold whitespace-nowrap">Paylaş</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reels')}
            aria-label="Videolar"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeView === 'reels'
                ? 'text-rose-600'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Film className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Reels</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            aria-label="Mesajlar"
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeView === 'messages'
                ? 'text-rose-600'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <div className="relative">
              <MessageCircle className="w-5 h-5" />
              {unreadDmCount > 0 && (
                <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-white dark:ring-zinc-950" />
              )}
            </div>
            <span className="text-[10px] font-medium whitespace-nowrap">Mesaj</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            aria-label="Profil"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeView === 'profile'
                ? 'text-rose-600'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Profil</span>
          </button>
        </div>
      </nav>
    </>
  );
}
