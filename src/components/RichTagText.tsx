import React, { useMemo } from 'react';
import { BadgeCheck, Hash } from 'lucide-react';
import type { Post, UserProfile } from '../types';
import { BusinessVerifiedBadge } from './BusinessVerifiedBadge';
import { UserAvatar } from './MediaRenderer';

const DEFAULT_SUGGESTED_TAGS = [
  '#vipaura',
  '#bakı',
  '#baku',
  '#azərbaycan',
  '#kəşfet',
  '#reels',
  '#trend',
  '#foto',
  '#avto',
  '#səyahət',
  '#qəhvə',
];

const TOKEN_RE = /([#@][a-zA-Z0-9_.əıöüğşçƏİÖÜĞŞÇ]+)/g;

export function extractMentions(text: string): string[] {
  const matches = (text || '').match(/@[a-zA-Z0-9_.]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export function extractCaptionTags(text: string): string[] {
  const matches = (text || '').match(/#[a-zA-Z0-9_əıöüğşçƏİÖÜĞŞÇ]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((t) => t.toLowerCase())));
}

interface RichTagTextProps {
  text: string;
  creators?: UserProfile[];
  onSelectHashtag?: (tag: string) => void;
  onSelectAuthor?: (authorId: string) => void;
  onSelectUsername?: (username: string) => void;
  darkOverlay?: boolean;
  className?: string;
}

export function RichTagText({
  text,
  creators = [],
  onSelectHashtag,
  onSelectAuthor,
  onSelectUsername,
  darkOverlay = false,
  className = '',
}: RichTagTextProps) {
  const parts = useMemo(() => (text || '').split(TOKEN_RE), [text]);
  const creatorByUsername = useMemo(() => {
    const map = new Map<string, UserProfile>();
    creators.forEach((c) => {
      if (c.username) map.set(c.username.toLowerCase(), c);
    });
    return map;
  }, [creators]);

  const hashtagClass = darkOverlay
    ? 'text-sky-300 hover:text-sky-200 font-semibold hover:underline cursor-pointer'
    : 'text-sky-600 dark:text-sky-400 font-medium hover:underline cursor-pointer';

  const mentionClass = darkOverlay
    ? 'text-white font-semibold hover:underline cursor-pointer'
    : 'text-sky-700 dark:text-sky-300 font-semibold hover:underline cursor-pointer';

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith('#') && part.length > 1) {
          const cleanTag = part.replace(/[.,!?;:]+$/, '');
          const trailing = part.slice(cleanTag.length);
          if (cleanTag.length > 1 && onSelectHashtag) {
            return (
              <React.Fragment key={idx}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectHashtag(cleanTag.toLowerCase());
                  }}
                  className={hashtagClass}
                >
                  {cleanTag}
                </button>
                {trailing}
              </React.Fragment>
            );
          }
          return (
            <span key={idx} className={hashtagClass}>
              {part}
            </span>
          );
        }

        if (part.startsWith('@') && part.length > 1) {
          const cleanMention = part.replace(/[.,!?;:]+$/, '');
          const trailing = part.slice(cleanMention.length);
          const handle = cleanMention.slice(1).toLowerCase();
          const matchedCreator = creatorByUsername.get(handle);
          const clickable = Boolean(
            matchedCreator
              ? onSelectAuthor || onSelectUsername
              : onSelectUsername
          );
          if (cleanMention.length > 1 && clickable) {
            return (
              <React.Fragment key={idx}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (matchedCreator && onSelectAuthor) {
                      onSelectAuthor(matchedCreator.uid);
                    } else if (onSelectUsername) {
                      onSelectUsername(handle);
                    }
                  }}
                  className={mentionClass}
                >
                  {cleanMention}
                </button>
                {trailing}
              </React.Fragment>
            );
          }
          return (
            <span key={idx} className={mentionClass}>
              {part}
            </span>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}

interface TagAutocompletePopoverProps {
  value: string;
  onChange: (nextValue: string) => void;
  creators?: UserProfile[];
  posts?: Post[];
  currentUserId?: string;
  dark?: boolean;
  position?: 'top' | 'bottom';
}

export function TagAutocompletePopover({
  value,
  onChange,
  creators = [],
  posts = [],
  currentUserId,
  dark = false,
  position = 'bottom',
}: TagAutocompletePopoverProps) {
  const activeMatch = useMemo(() => {
    const m = value.match(/(?:^|\s)([#@][a-zA-Z0-9_.əıöüğşçƏİÖÜĞŞÇ]*)$/);
    if (!m) return null;
    const token = m[1];
    return {
      trigger: token.charAt(0) as '#' | '@',
      query: token.slice(1).toLowerCase(),
      tokenStart: value.length - token.length,
    };
  }, [value]);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    DEFAULT_SUGGESTED_TAGS.forEach((t) => map.set(t, 0));
    posts.forEach((p) => {
      extractCaptionTags(p.caption).forEach((t) => {
        map.set(t, (map.get(t) || 0) + 1);
      });
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [posts]);

  const suggestions = useMemo(() => {
    if (!activeMatch) return null;
    if (activeMatch.trigger === '@') {
      const list = creators
        .filter((c) => c.uid !== currentUserId)
        .filter(
          (c) =>
            !activeMatch.query ||
            c.username.toLowerCase().includes(activeMatch.query) ||
            c.displayName.toLowerCase().includes(activeMatch.query)
        )
        .slice(0, 5);
      return { type: 'mention' as const, items: list };
    }
    const list = tagCounts
      .filter(
        (t) =>
          !activeMatch.query ||
          t.tag.slice(1).toLowerCase().includes(activeMatch.query)
      )
      .slice(0, 6);
    return { type: 'hashtag' as const, items: list };
  }, [activeMatch, creators, currentUserId, tagCounts]);

  if (!activeMatch || !suggestions || suggestions.items.length === 0) {
    return null;
  }

  const insertToken = (replacement: string) => {
    const prefix = value.slice(0, activeMatch.tokenStart);
    onChange(`${prefix}${replacement} `);
  };

  const containerClass = dark
    ? 'bg-zinc-900 border-zinc-700 text-white'
    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-50';

  const posClass =
    position === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

  return (
    <div
      className={`absolute left-0 right-0 ${posClass} z-30 rounded-xl border shadow-xl overflow-hidden max-h-48 overflow-y-auto ${containerClass}`}
    >
      {suggestions.type === 'mention'
        ? suggestions.items.map((creator) => (
            <button
              key={creator.uid}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertToken(`@${creator.username}`);
              }}
              className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                dark
                  ? 'hover:bg-zinc-800'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <UserAvatar
                src={creator.avatarUrl}
                name={creator.displayName}
                size="xs"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold flex items-center gap-1 truncate">
                  <span>@{creator.username}</span>
                  {creator.isVerifiedBadge && (
                    <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  )}
                  {creator.isBusinessVerified && (
                    <BusinessVerifiedBadge
                      size="sm"
                      businessName={creator.businessName}
                    />
                  )}
                </div>
                <div
                  className={`text-[11px] truncate ${
                    dark ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {creator.displayName}
                </div>
              </div>
            </button>
          ))
        : suggestions.items.map((item) => (
            <button
              key={item.tag}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertToken(item.tag);
              }}
              className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                dark
                  ? 'hover:bg-zinc-800'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                <span className="w-6 h-6 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                  <Hash className="w-3.5 h-3.5" />
                </span>
                <span>{item.tag}</span>
              </span>
              {item.count > 0 && (
                <span
                  className={`text-[11px] tabular-nums ${
                    dark ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {item.count} paylaşım
                </span>
              )}
            </button>
          ))}
    </div>
  );
}
