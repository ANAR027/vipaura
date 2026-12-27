# FORSAJ Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every user profile (`/users/{userId}`), post (`/posts/{postId}`), comment, like, bookmark, follow edge, and story must bind its owner/author field (`uid`, `authorId`, `userId`, `followerId`) strictly to `request.auth.uid`, and require `request.auth.token.email_verified == true`.
2. **PII Isolation**: Email addresses live exclusively in `/users/{userId}/private/info` and are strictly readable/writable only by `request.auth.uid == userId`. Public `/users/{userId}` documents never contain PII.
3. **Counter Atomicity (`likesCount`, `commentsCount`, `followersCount`)**: Non-owners cannot arbitrarily overwrite post counters or profile follower counts. Likes/unlikes, comments, and follows MUST occur in an atomic batch synchronized via `existsAfter()` / `exists()` checks.
4. **Immutable Creation Fields**: `createdAt`, `authorId`, `uid`, `mediaType`, and `mediaUrl` cannot be altered after creation. Timestamps must match `request.time`.
5. **No Orphaned Subcollections**: Creating a like, comment, or bookmark requires `exists()` on the parent `/posts/{postId}` document.
6. **Path ID & Payload Size Bounds**: All path IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string field enforces explicit `maxLength` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Spoofed Post Author**: Authenticated user A submits `POST /posts/p1` with `authorId: "user_B"`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: User A creates `/users/user_A` with extra ghost field `isVerified: true` or `role: "admin"`. -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a post. -> `PERMISSION_DENIED`.
4. **PII Snooping**: User A reads `/users/user_B/private/info`. -> `PERMISSION_DENIED`.
5. **Fake Like Inflation (Non-Atomic)**: User A updates `/posts/p1` setting `likesCount: 9999` without creating `/posts/p1/likes/user_A` in the same batch. -> `PERMISSION_DENIED`.
6. **Counter Decrement Attack**: User A updates `/posts/p1` setting `likesCount: 0` when they never liked the post. -> `PERMISSION_DENIED`.
7. **Orphaned Comment**: User A creates `/posts/nonexistent_post/comments/c1`. -> `PERMISSION_DENIED`.
8. **Foreign Like Deletion**: User A deletes `/posts/p1/likes/user_B`. -> `PERMISSION_DENIED`.
9. **Immutable Timestamp Backdating**: User A creates a post with `createdAt` set to a past client timestamp (`2020-01-01`). -> `PERMISSION_DENIED`.
10. **Foreign Post Edit/Delete**: User A tries to update `caption` or delete `/posts/p_owned_by_B`. -> `PERMISSION_DENIED`.
11. **Oversized Caption / ID Poisoning**: User A submits a 500-char ID or 5,000-char caption on `/posts/{id}`. -> `PERMISSION_DENIED`.
12. **Blanket Unscoped Query / Bookmark Snooping**: User A lists `/users/user_B/bookmarks` or updates `posts/{p1}` with `authorId` changed. -> `PERMISSION_DENIED`.
