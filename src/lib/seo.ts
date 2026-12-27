export const DEFAULT_SEO_TITLE = 'VipAura — Canlı Yayım, Reels və Sosial Şəbəkə';
export const DEFAULT_SEO_DESCRIPTION =
  'VipAura ilə canlı yayım açın, PK yarışlarına qoşulun, Reels və foto paylaşın, dostlarla mesajlaşın. Azərbaycanın yeni nəsil sosial şəbəkəsinə qoşulun!';
export const DEFAULT_SEO_IMAGE =
  '/assets/aistudio/file_000000002d6482109884b11465788ecd_b8535787.png';

function setMetaTag(selector: string, attrName: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalLink(url: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

function resolveAbsoluteUrl(urlOrPath: string): string {
  if (!urlOrPath) return `${window.location.origin}${DEFAULT_SEO_IMAGE}`;
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  const path = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`;
  return `${window.location.origin}${path}`;
}

/**
 * Dynamically keeps page title, description, canonical link, OpenGraph, and Twitter tags in sync.
 */
export function updatePageSeo(params: {
  title?: string;
  description?: string;
  image?: string;
  url?: string;
}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const title = (params.title || DEFAULT_SEO_TITLE).trim();
  const description = (params.description || DEFAULT_SEO_DESCRIPTION).trim().slice(0, 160);
  const canonicalUrl = params.url || `${window.location.origin}${window.location.pathname}`;
  const imageUrl = resolveAbsoluteUrl(params.image || DEFAULT_SEO_IMAGE);

  document.title = title;
  setCanonicalLink(canonicalUrl);
  setMetaTag('meta[name="description"]', 'name', 'description', description);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', description);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', imageUrl);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', description);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', imageUrl);
}
