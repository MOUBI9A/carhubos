/** What the page says to the app. */
export type PageMessage =
  | { type: 'page'; color: string; dark: boolean; lang: string }
  | { type: 'file'; name: string; mime: string; data: string }
  | { type: 'share'; title?: string; text?: string; url?: string }
  | { type: 'open'; url: string }
  | { type: 'problem' }
  | { type: 'lock'; on: boolean };

export const MAX_FILE = 25 * 1024 * 1024;

export function readMessage(raw: string): PageMessage | null {
  try {
    const m = JSON.parse(raw) as PageMessage;
    return m && typeof m === 'object' && typeof m.type === 'string' ? m : null;
  } catch {
    return null;
  }
}

/**
 * Runs in the page before anything else. A page inside an app cannot save a file, open a second
 * window or share, so these three go through the app. It also tells the app the colour and the
 * language of the page, for the bar at the top and the texts of the app.
 */
export const PAGE_SCRIPT = `(function () {
  if (window.CarHubApp) return;
  var say = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  window.CarHubApp = { version: 1, canLock: false, locked: false, lock: function (on) { say({ type: 'lock', on: !!on }); } };

  var blobs = new Map();
  var make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (b) {
    var u = make(b);
    if (b instanceof Blob) { blobs.set(u, b); if (blobs.size > 20) blobs.delete(blobs.keys().next().value); }
    return u;
  };
  var save = function (a) {
    var blob = a.hasAttribute('download') && blobs.get(a.href);
    if (!blob) return false;
    if (blob.size > ${MAX_FILE}) { say({ type: 'problem' }); return true; }
    var reader = new FileReader();
    reader.onerror = function () { say({ type: 'problem' }); };
    reader.onload = function () {
      say({ type: 'file', name: a.download, mime: blob.type, data: String(reader.result).split(',')[1] || '' });
    };
    reader.readAsDataURL(blob);
    return true;
  };
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!save(this)) click.call(this); };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[download]');
    if (a && save(a)) e.preventDefault();
  }, true);

  window.open = function (url) {
    var go = function (u) { if (u) say({ type: 'open', url: new URL(String(u), location.href).href }); };
    go(url);
    var w = { closed: false, close: function () { this.closed = true; }, focus: function () {} };
    Object.defineProperty(w, 'location', {
      get: function () { return { set href(u) { go(u); }, assign: go, replace: go }; },
      set: go,
    });
    return w;
  };

  if (!navigator.share) {
    navigator.share = function (d) { say({ type: 'share', title: d && d.title, text: d && d.text, url: d && d.url }); return Promise.resolve(); };
  }

  var last = '';
  var look = function () {
    if (!document.body) return;
    var m = {
      type: 'page',
      color: getComputedStyle(document.body).backgroundColor,
      dark: document.documentElement.getAttribute('data-theme') === 'dark',
      lang: document.documentElement.lang || 'fr',
    };
    var now = JSON.stringify(m);
    if (now !== last) { last = now; say(m); }
  };
  document.addEventListener('DOMContentLoaded', function () {
    look();
    new MutationObserver(look).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang', 'class'] });
  });
})(); true;`;

/** Tells the page if this phone can lock the app, and if it is on. */
export const lockState = (canLock: boolean, locked: boolean) =>
  `if (window.CarHubApp) { window.CarHubApp.canLock = ${canLock}; window.CarHubApp.locked = ${locked}; window.dispatchEvent(new Event('carhubapp')); } true;`;
