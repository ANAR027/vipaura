import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { formatRelativeTimeAz } from '../lib/validation';
import { acquireVideoModalLock } from '../lib/videoPlaybackState';
import type { LiveStream, Story, UserProfile } from '../types';
import { MediaRenderer, UserAvatar } from './MediaRenderer';

interface StoriesStripProps {
  stories: Story[];
  liveStreams?: LiveStream[];
  currentUser: UserProfile | null;
  onAddStory: () => void;
  onOpenLiveStream?: (stream: LiveStream) => void;
  onDeleteStory?: (storyId: string) => Promise<void>;
  onSelectAuthor: (authorId: string) => void;
}

export function StoriesStrip({
  stories,
  liveStreams = [],
  currentUser,
  onAddStory,
  onOpenLiveStream,
  onDeleteStory,
  onSelectAuthor,
}: StoriesStripProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [deletingStory, setDeletingStory] = useState(false);
  const activeStory = activeIndex !== null ? stories[activeIndex] ?? null : null;

  useEffect(() => {
    if (activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
      if (e.key === 'ArrowRight') {
        setActiveIndex((prev) =>
          prev !== null && prev < stories.length - 1 ? prev + 1 : null
        );
      }
      if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, stories.length]);

  const storyModalOpen = activeIndex !== null;

  useEffect(() => {
    if (!storyModalOpen) return;
    return acquireVideoModalLock();
  }, [storyModalOpen]);

  useEffect(() => {
    if (activeIndex === null || !activeStory) return;
    if (activeStory.mediaType === 'video') return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) =>
        prev !== null && prev < stories.length - 1 ? prev + 1 : null
      );
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [activeIndex, activeStory, stories.length]);

  return (
    <>
      <section
        aria-label="Hekayələr"
        className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-2xl p-4"
      >
        <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
          {/* Add Story trigger */}
          <button
            type="button"
            onClick={onAddStory}
            className="flex flex-col items-center gap-1.5 shrink-0 min-w-[68px] cursor-pointer group"
          >
            <div className="relative">
              <UserAvatar
                src={currentUser?.avatarUrl}
                name={currentUser?.displayName || 'Sən'}
                size="lg"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-rose-600 text-white border-2 border-white dark:border-zinc-900 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Plus className="w-3.5 h-3.5" />
              </span>
            </div>
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 max-w-[72px] truncate">
              Hekayən
            </span>
          </button>

          {/* Active Instagram Live Streams */}
          {liveStreams.map((live) => (
            <button
              key={live.id}
              type="button"
              onClick={() => onOpenLiveStream?.(live)}
              className="flex flex-col items-center gap-1.5 shrink-0 min-w-[68px] cursor-pointer group"
            >
              <div className="relative p-[2.5px] rounded-full bg-gradient-to-tr from-[#F77737] via-[#E1306C] to-[#833AB4] group-hover:scale-[1.03] transition-transform">
                <div className="rounded-full p-[2px] bg-white dark:bg-zinc-900">
                  <UserAvatar
                    src={live.hostAvatarUrl}
                    name={live.hostDisplayName || live.hostUsername}
                    size="lg"
                  />
                </div>
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-[4px] bg-gradient-to-r from-[#FF0069] to-[#E1306C] text-white text-[9px] font-black tracking-wider border border-white dark:border-zinc-900 shadow-sm">
                  CANLI
                </span>
              </div>
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 max-w-[76px] truncate">
                {live.hostUsername}
              </span>
            </button>
          ))}

          {stories.map((story, idx) => (
            <button
              key={story.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className="flex flex-col items-center gap-1.5 shrink-0 min-w-[68px] cursor-pointer group"
            >
              <div className="group-hover:scale-[1.03] transition-transform">
                <UserAvatar
                  src={story.authorAvatarUrl}
                  name={story.authorUsername}
                  size="lg"
                  hasStoryRing
                />
              </div>
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 max-w-[76px] truncate">
                {story.authorUsername}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Fullscreen Story Viewer Modal */}
      {activeStory && activeIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveIndex(null)}
        >
          <div
            className="relative w-full max-w-md aspect-[9/16] max-h-[88dvh] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Progress bars */}
            <div className="absolute top-3 left-3 right-3 z-20 flex gap-1.5">
              {stories.map((s, idx) => (
                <div
                  key={s.id}
                  className="h-0.5 flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white transition-all ${
                      idx <= activeIndex ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveIndex(null);
                  onSelectAuthor(activeStory.authorId);
                }}
                className="flex items-center gap-2.5 text-left cursor-pointer"
              >
                <UserAvatar
                  src={activeStory.authorAvatarUrl}
                  name={activeStory.authorUsername}
                  size="sm"
                />
                <div className="text-white">
                  <div className="text-sm font-semibold leading-tight">
                    {activeStory.authorUsername}
                  </div>
                  <div className="text-xs text-white/75">
                    {formatRelativeTimeAz(activeStory.createdAtMs)}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1">
                {currentUser &&
                  activeStory.authorId === currentUser.uid &&
                  !activeStory.isDemo &&
                  onDeleteStory && (
                    <button
                      type="button"
                      disabled={deletingStory}
                      onClick={async () => {
                        if (deletingStory) return;
                        setDeletingStory(true);
                        try {
                          await onDeleteStory(activeStory.id);
                          setActiveIndex(null);
                        } catch {
                          // keep modal open if delete fails
                        } finally {
                          setDeletingStory(false);
                        }
                      }}
                      aria-label="Hekayəni sil"
                      className="min-w-[40px] min-h-[40px] rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-rose-600 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setActiveIndex(null)}
                  aria-label="Bağla"
                  className="min-w-[40px] min-h-[40px] rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Story Media */}
            <div className="flex-1 w-full h-full">
              <MediaRenderer
                mediaType={activeStory.mediaType}
                mediaUrl={activeStory.mediaUrl}
                alt={activeStory.caption || activeStory.authorUsername}
                autoPlayVideo
                bypassModalLock
                loopVideo={false}
                onVideoEnded={() =>
                  setActiveIndex((prev) =>
                    prev !== null && prev < stories.length - 1 ? prev + 1 : null
                  )
                }
              />
            </div>

            {/* Caption Scrim */}
            {activeStory.caption && (
              <div className="absolute bottom-0 left-0 right-0 z-10 p-5 pt-12 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                <p className="text-sm text-white leading-relaxed">
                  {activeStory.caption}
                </p>
              </div>
            )}

            {/* Prev / Next Navigation */}
            {activeIndex > 0 && (
              <button
                type="button"
                onClick={() => setActiveIndex(activeIndex - 1)}
                aria-label="Əvvəlki hekayə"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 min-w-[40px] min-h-[40px] rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {activeIndex < stories.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveIndex(activeIndex + 1)}
                aria-label="Növbəti hekayə"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 min-w-[40px] min-h-[40px] rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/70 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
