import type { Post, PostVisibility } from '../types';

export interface PostVisibilityMeta {
  value: PostVisibility;
  label: string;
  shortLabel: string;
  description: string;
}

export const POST_VISIBILITY_OPTIONS: PostVisibilityMeta[] = [
  {
    value: 'public',
    label: 'Hamı',
    shortLabel: 'Hamı',
    description: 'Hər kəs baxa bilər',
  },
  {
    value: 'followers',
    label: 'Səni izləyənlər',
    shortLabel: 'İzləyicilər',
    description: 'Yalnız səni takib edən istifadəçilər',
  },
  {
    value: 'following',
    label: 'Sənin izlədiklərin',
    shortLabel: 'İzlədiklərin',
    description: 'Yalnız sənin takib etdiyin istifadəçilər',
  },
  {
    value: 'friends',
    label: 'Dostlar',
    shortLabel: 'Dostlar',
    description: 'Qarşılıqlı takib etdiyin istifadəçilər',
  },
  {
    value: 'private',
    label: 'Yalnız mən',
    shortLabel: 'Yalnız mən',
    description: 'Yalnız özün baxa bilərsən',
  },
];

export function normalizePostVisibility(value: unknown): PostVisibility {
  if (
    value === 'followers' ||
    value === 'following' ||
    value === 'friends' ||
    value === 'private'
  ) {
    return value;
  }
  return 'public';
}

export function getPostVisibilityMeta(value?: unknown): PostVisibilityMeta {
  const normalized = normalizePostVisibility(value);
  return (
    POST_VISIBILITY_OPTIONS.find((opt) => opt.value === normalized) ||
    POST_VISIBILITY_OPTIONS[0]
  );
}

export function canCommentOnPost(post: Pick<Post, 'allowComments'>): boolean {
  return post.allowComments !== false;
}

export function canDownloadPost(
  post: Pick<Post, 'allowDownload' | 'authorId'>,
  currentUserId?: string
): boolean {
  if (currentUserId && currentUserId === post.authorId) {
    return true;
  }
  return post.allowDownload !== false;
}

export function canViewerSeePost(
  post: Pick<Post, 'visibility' | 'authorId'>,
  viewerId: string | undefined,
  viewerFollowingIds: Set<string>,
  viewerFollowerIds: Set<string>
): boolean {
  const vis = normalizePostVisibility(post.visibility);
  if (vis === 'public') return true;
  if (!viewerId) return false;
  if (post.authorId === viewerId) return true;
  if (vis === 'followers') return viewerFollowingIds.has(post.authorId);
  if (vis === 'following') return viewerFollowerIds.has(post.authorId);
  if (vis === 'friends') {
    return (
      viewerFollowingIds.has(post.authorId) &&
      viewerFollowerIds.has(post.authorId)
    );
  }
  return false;
}

export interface PostPrivacySettingsUpdate {
  visibility: PostVisibility;
  allowComments: boolean;
  allowDownload: boolean;
}
