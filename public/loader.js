/*
 * IndyPlayer embed loader.
 *
 * Paste this alongside every <div data-indyplayer-id="..."> placeholder
 * (exactly what "Embed code" copies) — it's safe to include on as many
 * pages/posts as you like. It self-guards against running twice, and once
 * it's executed, its state (the position-tracking loop, the message
 * listener, which player is pinned) lives on `window` for the rest of the
 * browser tab's life — removing the original <script> tag's DOM node later
 * (e.g. because your app's router swapped that page out) does not undo any
 * of this. That's what lets a pinned player survive client-side navigation
 * to other pages of the same app: nothing here depends on where the
 * <script> tag happened to be written.
 *
 * How it actually works:
 *  - Every managed iframe is appended directly to <body> ONCE and never
 *    moved again. Moving a live cross-origin iframe to a new DOM parent is
 *    NOT safe — browsers can (and reliably do, under Chromium's
 *    site-isolation) throw away and reload its document when its position
 *    in the frame tree changes, which would kill playback. Instead, each
 *    iframe is `position: fixed` and gets repositioned every frame to sit
 *    exactly on top of its placeholder — visually inline, structurally
 *    body-level. That's also what makes true docking possible at all: a
 *    `position: fixed` rule set *inside* the iframe's own document could
 *    never escape past that iframe's own box into the host page's real
 *    viewport, only the outer page's CSS on the iframe element itself can
 *    do that.
 *  - "Pinning" is just switching that same iframe's fixed coordinates from
 *    "wherever the placeholder currently is" to "bottom of the viewport" —
 *    a style change, not a DOM move. Because the iframe was never a child
 *    of the placeholder, the placeholder's page being unmounted by the
 *    host's router (client-side navigation) has no effect on it.
 *  - Only one player can be pinned at a time. Pinning a second player
 *    un-pins (and, if its placeholder still exists, restores inline)
 *    whichever was pinned before.
 */
(function () {
  if (window.__indyplayerLoader) return;
  window.__indyplayerLoader = true;

  var SELECTOR = "[data-indyplayer-id]";
  var MESSAGE_SOURCE = "indyplayer";
  var HOST_MESSAGE_SOURCE = "indyplayer-host";
  var INLINE_MAX_WIDTH = 768;
  var DEFAULT_HEIGHT = 520;

  var currentScript = document.currentScript;
  var ORIGIN = currentScript ? new URL(currentScript.src, window.location.href).origin : window.location.origin;

  // placeholder element -> { playerId, iframe, placeholder, height, lastRect }
  var entries = new Map();
  var pinnedPlaceholder = null;
  var rafHandle = null;

  function isVisible(el) {
    return el.getClientRects().length > 0;
  }

  function createEntry(placeholder, playerId) {
    var iframe = document.createElement("iframe");
    iframe.src = ORIGIN + "/embed/" + encodeURIComponent(playerId);
    iframe.setAttribute("allow", "autoplay");
    iframe.setAttribute("loading", "lazy");
    iframe.style.cssText = "position:fixed;border:0;overflow:hidden;background:#000;z-index:2147483000;";
    document.body.appendChild(iframe);

    placeholder.style.display = "block";
    placeholder.style.width = "100%";
    placeholder.style.maxWidth = INLINE_MAX_WIDTH + "px";
    placeholder.style.height = DEFAULT_HEIGHT + "px";

    var entry = { playerId: playerId, iframe: iframe, placeholder: placeholder, height: DEFAULT_HEIGHT, lastRect: null };
    entries.set(placeholder, entry);
    positionInline(entry, true);
    return entry;
  }

  function applyHeight(entry) {
    entry.iframe.style.height = entry.height + "px";
    if (entry.placeholder !== pinnedPlaceholder) entry.placeholder.style.height = entry.height + "px";
  }

  function positionInline(entry, force) {
    var rect = entry.placeholder.getBoundingClientRect();
    var last = entry.lastRect;
    if (!force && last && last.top === rect.top && last.left === rect.left && last.width === rect.width) return;
    entry.lastRect = { top: rect.top, left: rect.left, width: rect.width };
    entry.iframe.style.top = rect.top + "px";
    entry.iframe.style.left = rect.left + "px";
    entry.iframe.style.right = "";
    entry.iframe.style.bottom = "";
    entry.iframe.style.width = rect.width + "px";
    entry.iframe.style.borderRadius = "16px";
    entry.iframe.style.display = rect.width > 0 && isVisible(entry.placeholder) ? "block" : "none";
    applyHeight(entry);
  }

  function positionDock(entry) {
    entry.lastRect = null;
    entry.iframe.style.top = "";
    entry.iframe.style.left = "0px";
    entry.iframe.style.right = "0px";
    entry.iframe.style.bottom = "0px";
    entry.iframe.style.width = "100%";
    entry.iframe.style.borderRadius = "0px";
    entry.iframe.style.display = "block";
    applyHeight(entry);
  }

  function tick() {
    entries.forEach(function (entry) {
      if (entry.placeholder === pinnedPlaceholder) return;
      if (!entry.placeholder.isConnected) return;
      positionInline(entry, false);
    });
    rafHandle = requestAnimationFrame(tick);
  }

  function scan() {
    var placeholders = document.querySelectorAll(SELECTOR);
    for (var i = 0; i < placeholders.length; i++) {
      var placeholder = placeholders[i];
      if (entries.has(placeholder)) continue;
      var playerId = placeholder.getAttribute("data-indyplayer-id");
      if (!playerId) continue;

      // The currently-pinned player's origin spot shouldn't get a second,
      // independent iframe of the same player — that would just be a
      // separate, out-of-sync playback session running alongside it.
      if (pinnedPlaceholder) {
        var pinnedEntry = entries.get(pinnedPlaceholder);
        if (pinnedEntry && pinnedEntry.playerId === playerId) continue;
      }

      createEntry(placeholder, playerId);
    }

    entries.forEach(function (entry, placeholder) {
      if (placeholder.isConnected) return;
      if (placeholder === pinnedPlaceholder) return; // keep the docked one alive
      entry.iframe.remove();
      entries.delete(placeholder);
    });
  }

  function scheduleScan() {
    requestAnimationFrame(scan);
  }

  function findEntryByWindow(win) {
    for (var pair of entries.entries()) {
      if (pair[1].iframe.contentWindow === win) return pair[1];
    }
    return null;
  }

  function pin(entry) {
    if (pinnedPlaceholder && pinnedPlaceholder !== entry.placeholder) {
      var prev = entries.get(pinnedPlaceholder);
      if (prev) unpinEntry(prev, true);
    }
    pinnedPlaceholder = entry.placeholder;
    positionDock(entry);
    entry.iframe.contentWindow.postMessage(
      { source: HOST_MESSAGE_SOURCE, type: "mode", mode: "docked", playerId: entry.playerId },
      ORIGIN,
    );
  }

  function unpinEntry(entry, silent) {
    if (pinnedPlaceholder === entry.placeholder) pinnedPlaceholder = null;

    if (entry.placeholder.isConnected) {
      positionInline(entry, true);
      if (!silent) {
        entry.iframe.contentWindow.postMessage(
          { source: HOST_MESSAGE_SOURCE, type: "mode", mode: "inline", playerId: entry.playerId },
          ORIGIN,
        );
      }
    } else {
      entry.iframe.remove();
      entries.delete(entry.placeholder);
    }
    scheduleScan();
  }

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN) return;
    var data = event.data;
    if (!data || data.source !== MESSAGE_SOURCE) return;

    if (data.type === "size") {
      var sized = findEntryByWindow(event.source);
      if (sized) {
        sized.height = data.height;
        if (sized.placeholder === pinnedPlaceholder) positionDock(sized);
        else positionInline(sized, true);
      }
      return;
    }

    if (data.type === "pin") {
      var toPin = findEntryByWindow(event.source);
      if (toPin) pin(toPin);
      return;
    }

    if (data.type === "unpin") {
      var toUnpin = findEntryByWindow(event.source);
      if (toUnpin && pinnedPlaceholder === toUnpin.placeholder) unpinEntry(toUnpin, false);
      return;
    }
  });

  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  rafHandle = requestAnimationFrame(tick);

  if (document.body) scan();
  else document.addEventListener("DOMContentLoaded", scan);
})();
