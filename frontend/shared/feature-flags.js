/**
 * Client-side mirror of server/shared/feature-flags.mjs.
 *
 * The server exposes /api/v1/shared/feature-flags as the canonical source.
 * This module fetches once and caches on window.__HEALTHER_FLAGS__.
 */
(function () {
  if (typeof window === 'undefined') return;
  if (window.__HEALTHER_FLAGS__) return;
  window.__HEALTHER_FLAGS__ = {};
  window.__HEALTHER_FLAGS_READY__ = fetch('/api/v1/shared/feature-flags')
    .then((r) => (r.ok ? r.json() : {}))
    .then((flags) => {
      window.__HEALTHER_FLAGS__ = flags || {};
      return window.__HEALTHER_FLAGS__;
    })
    .catch(() => ({}));
})();
