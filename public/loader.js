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
 *    body-level. Each embed always renders its full player, untouched,
 *    for as long as its placeholder exists — pinning never hides it.
 *  - The persistent mini-player ("the dock") is NOT another iframe. It's a
 *    small bar this script builds directly out of plain DOM/CSS, appears
 *    immediately the moment something is pinned, and stays visible for as
 *    long as anything is pinned — same page or ten pages later. It never
 *    holds its own audio; it just displays state reported by whichever
 *    iframe is actually pinned, and relays its own button clicks back to
 *    that iframe as commands. That split is what lets the original embed
 *    stay fully visible and interactive on its own page while a separate,
 *    always-on control surface also exists at the same time — one iframe
 *    can't visually be in two places at once, so this uses two different
 *    surfaces instead, kept in sync over postMessage.
 *  - Once a pinned player's placeholder actually disappears from the page
 *    (e.g. the host app's router navigated elsewhere), that iframe doesn't
 *    get removed — removing it would kill its audio. It's just made
 *    invisible (`visibility: hidden`) and left running in the background;
 *    the dock is already showing and controlling it.
 *  - Only one player can be pinned at a time. Pinning a second player tells
 *    the first to unpin itself (so its own pin button resets) and takes
 *    over the dock.
 *  - Only one embedded player plays at a time. Each embed is its own
 *    isolated iframe with its own audio element, so starting playback in
 *    one tells every other managed iframe to pause.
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

  // placeholder element -> { playerId, iframe, placeholder, height, lastRect, hidden, state }
  var entries = new Map();
  var pinnedEntry = null;
  var dockPosition = "bottom";
  var dockEl = null;
  var rafHandle = null;

  // ---------- inline (unpinned-visual) iframe positioning ----------

  function isVisible(el) {
    return el.getClientRects().length > 0;
  }

  function createEntry(placeholder, playerId) {
    var iframe = document.createElement("iframe");
    iframe.src = ORIGIN + "/embed/" + encodeURIComponent(playerId);
    iframe.setAttribute("allow", "autoplay");
    iframe.setAttribute("loading", "lazy");
    // top/left stay 0 for this iframe's whole life - positionInline moves
    // it via `transform` instead (see there for why).
    iframe.style.cssText =
      "position:fixed;top:0;left:0;border:0;overflow:hidden;background:#000;z-index:2147483000;will-change:transform;";
    document.body.appendChild(iframe);

    placeholder.style.display = "block";
    placeholder.style.width = "100%";
    placeholder.style.maxWidth = INLINE_MAX_WIDTH + "px";
    placeholder.style.height = DEFAULT_HEIGHT + "px";

    var entry = {
      playerId: playerId,
      iframe: iframe,
      placeholder: placeholder,
      height: DEFAULT_HEIGHT,
      lastRect: null,
      hidden: false,
      state: null,
    };
    entries.set(placeholder, entry);
    positionInline(entry, true);
    return entry;
  }

  function applyHeight(entry) {
    entry.iframe.style.height = entry.height + "px";
    entry.placeholder.style.height = entry.height + "px";
  }

  function positionInline(entry, force) {
    var rect = entry.placeholder.getBoundingClientRect();
    var last = entry.lastRect;
    if (!force && last && last.top === rect.top && last.left === rect.left && last.width === rect.width) return;
    entry.lastRect = { top: rect.top, left: rect.left, width: rect.width };
    entry.iframe.style.visibility = "visible";
    // `transform` instead of top/left: both move a `position:fixed` element
    // the same way, but top/left force the browser to redo layout for this
    // element on every single write (every scroll frame, for every visible
    // embed), where transform goes straight to the compositor. That's on
    // top of this position update already being a frame (or more) behind
    // the actual, natively-scrolled placeholder underneath it - real
    // scroll is compositor-driven and needs no JS at all to keep up, this
    // does - so keeping this write as cheap as possible is what actually
    // narrows that gap rather than closing it outright.
    entry.iframe.style.transform = "translate3d(" + rect.left + "px," + rect.top + "px,0)";
    entry.iframe.style.width = rect.width + "px";
    entry.iframe.style.borderRadius = "16px";
    entry.iframe.style.display = rect.width > 0 && isVisible(entry.placeholder) ? "block" : "none";
    applyHeight(entry);
  }

  function hideOffscreen(entry) {
    if (entry.hidden) return;
    entry.hidden = true;
    entry.lastRect = null;
    // Not display:none / removed — that would tear down its audio. Just
    // invisible and out of the way; it keeps running and keeps posting
    // state, which the dock (already visible) is showing.
    entry.iframe.style.visibility = "hidden";
    entry.iframe.style.transform = "translate3d(0,0,0)";
    entry.iframe.style.width = "1px";
    entry.iframe.style.height = "1px";
  }

  function tick() {
    entries.forEach(function (entry) {
      if (entry.hidden) return;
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
      // Every placeholder is its own independent widget instance, even
      // when several reference the same player (e.g. the same playlist
      // shared in more than one feed post) — each gets its own iframe.
      // Cross-iframe pause coordination keeps them from audibly
      // overlapping, not deduping here.
      createEntry(placeholder, playerId);
    }

    entries.forEach(function (entry, placeholder) {
      if (placeholder.isConnected) return;
      if (entry === pinnedEntry) {
        hideOffscreen(entry);
        return;
      }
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

  // A gesture over the embed that its own content (EmbedRoot.tsx) decided
  // isn't for anything inside the iframe - not dragging a slider, not
  // scrolling an internal list that still has room - gets forwarded here
  // as a plain delta instead. This is the same "walk up from the
  // placeholder for the nearest scrollable box" a normal nested child
  // would resolve on its own via ordinary scroll chaining; the fixed,
  // body-level iframe sitting on top of that placeholder can't rely on
  // that happening for it, since structurally it isn't a descendant of
  // whatever container the placeholder actually scrolls inside (a host
  // page's own independently-scrolling panel, say) - only visually
  // stacked on top of it.
  function scrollHostBy(placeholder, deltaY, deltaX) {
    var node = placeholder.parentElement;
    while (node && node !== document.body) {
      var style = getComputedStyle(node);
      var canScrollY = (style.overflowY === "auto" || style.overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1;
      var canScrollX = (style.overflowX === "auto" || style.overflowX === "scroll") && node.scrollWidth > node.clientWidth + 1;
      if (canScrollY || canScrollX) {
        if (canScrollY && deltaY) node.scrollTop += deltaY;
        if (canScrollX && deltaX) node.scrollLeft += deltaX;
        return;
      }
      node = node.parentElement;
    }
    // No nested scrollable ancestor - e.g. a placeholder embedded directly
    // in a normal page, which just scrolls as a whole with `window`.
    window.scrollBy(deltaX || 0, deltaY || 0);
  }

  // ---------- the dock (a real piece of UI this script owns, not an iframe) ----------

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="2.4" height="14"/><path d="M19 5v14L8 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="16.6" y="5" width="2.4" height="14"/><path d="M5 5v14l11-7z"/></svg>',
    top: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    bottom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  var DOCK_STYLE = [
    ".ipl-dock{position:fixed;left:0;right:0;z-index:2147483647;display:none;align-items:center;gap:10px;",
    "padding:8px 14px;background:linear-gradient(to bottom,rgba(23,23,23,.97),rgba(0,0,0,.97));",
    "backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);color:#fff;",
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;box-sizing:border-box}",
    ".ipl-dock,.ipl-dock *{box-sizing:border-box}",
    ".ipl-dock[data-pos=bottom]{bottom:0;border-top:1px solid rgba(255,255,255,.1)}",
    ".ipl-dock[data-pos=top]{top:0;border-bottom:1px solid rgba(255,255,255,.1)}",
    ".ipl-cover{width:40px;height:40px;border-radius:8px;overflow:hidden;flex:0 0 auto;background:rgba(255,255,255,.06)}",
    ".ipl-cover img{width:100%;height:100%;object-fit:cover;display:block}",
    ".ipl-meta{min-width:0;width:96px;flex:0 0 auto}",
    ".ipl-meta p{margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}",
    ".ipl-title{font-size:13px}",
    ".ipl-sub{font-size:11px;color:rgba(255,255,255,.4)}",
    ".ipl-controls{display:flex;align-items:center;gap:2px;flex:0 0 auto}",
    ".ipl-btn{width:30px;height:30px;border-radius:999px;border:none;background:transparent;color:rgba(255,255,255,.7);",
    "display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}",
    ".ipl-btn:hover{background:rgba(255,255,255,.1);color:#fff}",
    ".ipl-btn:disabled{opacity:.3;pointer-events:none}",
    ".ipl-btn svg{width:14px;height:14px}",
    ".ipl-play{width:34px;height:34px;background:#fff;color:#000}",
    ".ipl-play:hover{background:#fff;color:#000}",
    ".ipl-play svg{width:15px;height:15px}",
    ".ipl-seekwrap{flex:1 1 auto;min-width:60px;display:flex;align-items:center;gap:8px}",
    ".ipl-time{font-size:11px;color:rgba(255,255,255,.4);flex:0 0 auto;width:30px}",
    ".ipl-time.ipl-end{text-align:left}",
    ".ipl-time.ipl-start{text-align:right}",
    ".ipl-range{flex:1 1 auto;min-width:0;-webkit-appearance:none;appearance:none;height:4px;border-radius:2px;",
    "background:rgba(255,255,255,.2);accent-color:#fff;cursor:pointer}",
    ".ipl-volwrap{display:none;align-items:center;flex:0 0 auto}",
    "@media(min-width:640px){.ipl-volwrap{display:flex}}",
    ".ipl-volwrap .ipl-range{width:64px}",
    ".ipl-actions{display:flex;align-items:center;gap:2px;flex:0 0 auto;border-left:1px solid rgba(255,255,255,.1);padding-left:8px}",
  ].join("");

  function ensureDock() {
    if (dockEl) return dockEl;

    var style = document.createElement("style");
    style.textContent = DOCK_STYLE;
    document.head.appendChild(style);

    dockEl = document.createElement("div");
    dockEl.className = "ipl-dock";
    dockEl.setAttribute("data-pos", dockPosition);
    dockEl.innerHTML =
      '<div class="ipl-cover"><img alt="" /></div>' +
      '<div class="ipl-meta"><p class="ipl-title"></p><p class="ipl-sub"></p></div>' +
      '<div class="ipl-controls">' +
      '<button type="button" class="ipl-btn ipl-prev" title="Previous track">' + ICONS.prev + "</button>" +
      '<button type="button" class="ipl-btn ipl-play" title="Play">' + ICONS.play + "</button>" +
      '<button type="button" class="ipl-btn ipl-next" title="Next track">' + ICONS.next + "</button>" +
      "</div>" +
      '<div class="ipl-seekwrap">' +
      '<span class="ipl-time ipl-start">0:00</span>' +
      '<input type="range" class="ipl-range ipl-seek" min="0" max="0" step="0.1" value="0" />' +
      '<span class="ipl-time ipl-end">0:00</span>' +
      "</div>" +
      '<div class="ipl-volwrap"><input type="range" class="ipl-range ipl-volume" min="0" max="1" step="0.01" value="1" /></div>' +
      '<div class="ipl-actions">' +
      '<button type="button" class="ipl-btn ipl-dockpos" title="Dock to top">' + ICONS.top + "</button>" +
      '<button type="button" class="ipl-btn ipl-unpin" title="Unpin">' + ICONS.close + "</button>" +
      "</div>";
    document.body.appendChild(dockEl);

    var seek = dockEl.querySelector(".ipl-seek");
    var volume = dockEl.querySelector(".ipl-volume");
    var seeking = false;

    dockEl.querySelector(".ipl-play").addEventListener("click", function () {
      sendCommand("toggle");
    });
    dockEl.querySelector(".ipl-prev").addEventListener("click", function () {
      sendCommand("prev");
    });
    dockEl.querySelector(".ipl-next").addEventListener("click", function () {
      sendCommand("next");
    });
    seek.addEventListener("input", function () {
      seeking = true;
      sendCommand("seek", Number(seek.value));
    });
    seek.addEventListener("change", function () {
      seeking = false;
    });
    volume.addEventListener("input", function () {
      sendCommand("setVolume", Number(volume.value));
    });
    dockEl.querySelector(".ipl-dockpos").addEventListener("click", function () {
      dockPosition = dockPosition === "top" ? "bottom" : "top";
      dockEl.setAttribute("data-pos", dockPosition);
      renderDockPositionIcon();
    });
    dockEl.querySelector(".ipl-unpin").addEventListener("click", function () {
      if (pinnedEntry) unpin(pinnedEntry, false);
    });

    dockEl._seekEl = seek;
    dockEl._seeking = function () {
      return seeking;
    };
    return dockEl;
  }

  function renderDockPositionIcon() {
    dockEl.querySelector(".ipl-dockpos").innerHTML = dockPosition === "top" ? ICONS.bottom : ICONS.top;
    dockEl.querySelector(".ipl-dockpos").title = dockPosition === "top" ? "Dock to bottom" : "Dock to top";
  }

  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) seconds = 0;
    var m = Math.floor(seconds / 60);
    var s = Math.floor(seconds % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function renderDockState(state) {
    if (!dockEl || !state) return;
    dockEl.querySelector(".ipl-title").textContent = state.title || "";
    dockEl.querySelector(".ipl-sub").textContent = state.subtitle || "";
    var img = dockEl.querySelector(".ipl-cover img");
    if (state.cover && img.src !== state.cover) img.src = state.cover;
    dockEl.querySelector(".ipl-play").innerHTML = state.isPlaying ? ICONS.pause : ICONS.play;
    dockEl.querySelector(".ipl-play").title = state.isPlaying ? "Pause" : "Play";
    dockEl.querySelector(".ipl-prev").disabled = !state.canStep;
    dockEl.querySelector(".ipl-next").disabled = !state.canStep;

    var seek = dockEl._seekEl;
    if (!dockEl._seeking()) {
      seek.max = String(state.duration || 0);
      seek.value = String(Math.min(state.currentTime || 0, state.duration || 0));
    }
    dockEl.querySelector(".ipl-time.ipl-start").textContent = formatTime(state.currentTime || 0);
    dockEl.querySelector(".ipl-time.ipl-end").textContent = formatTime(state.duration || 0);
    dockEl.querySelector(".ipl-volume").value = String(state.volume != null ? state.volume : 1);
  }

  function sendCommand(command, value) {
    if (!pinnedEntry) return;
    pinnedEntry.iframe.contentWindow.postMessage(
      { source: HOST_MESSAGE_SOURCE, type: "command", command: command, value: value, playerId: pinnedEntry.playerId },
      ORIGIN,
    );
  }

  function showDock() {
    ensureDock();
    dockEl.style.display = "flex";
  }

  function hideDock() {
    if (dockEl) dockEl.style.display = "none";
  }

  // ---------- pin / unpin ----------

  function pin(entry) {
    if (pinnedEntry && pinnedEntry !== entry) {
      unpin(pinnedEntry, true);
    }
    pinnedEntry = entry;
    showDock();
    if (entry.state) renderDockState(entry.state);
  }

  function unpin(entry, replaced) {
    if (pinnedEntry !== entry) return;
    pinnedEntry = null;
    // A direct close (not a replace-by-another-pin) should stop playback too —
    // otherwise the audio keeps playing with no visible control left to stop
    // it until the user navigates back to wherever it's embedded.
    if (!replaced) {
      entry.iframe.contentWindow.postMessage(
        { source: HOST_MESSAGE_SOURCE, type: "pause", playerId: entry.playerId },
        ORIGIN,
      );
    }
    entry.iframe.contentWindow.postMessage(
      { source: HOST_MESSAGE_SOURCE, type: "forceUnpin", playerId: entry.playerId },
      ORIGIN,
    );
    hideDock();

    if (!entry.placeholder.isConnected) {
      entry.iframe.remove();
      entries.delete(entry.placeholder);
    } else if (entry.hidden) {
      entry.hidden = false;
      positionInline(entry, true);
    }
    if (!replaced) scheduleScan();
  }

  // ---------- message handling ----------

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN) return;
    var data = event.data;
    if (!data || data.source !== MESSAGE_SOURCE) return;
    var entry = findEntryByWindow(event.source);
    if (!entry) return;

    if (data.type === "size") {
      entry.height = data.height;
      if (!entry.hidden) positionInline(entry, true);
      return;
    }

    if (data.type === "state") {
      entry.state = data.state;
      if (entry === pinnedEntry) renderDockState(entry.state);
      return;
    }

    if (data.type === "pin") {
      pin(entry);
      return;
    }

    if (data.type === "unpin") {
      if (pinnedEntry === entry) unpin(entry, false);
      return;
    }

    if (data.type === "playing") {
      entries.forEach(function (other) {
        if (other === entry) return;
        other.iframe.contentWindow.postMessage({ source: HOST_MESSAGE_SOURCE, type: "pause", playerId: other.playerId }, ORIGIN);
      });
      return;
    }

    if (data.type === "scroll") {
      scrollHostBy(entry.placeholder, data.deltaY, data.deltaX);
      return;
    }
  });

  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  rafHandle = requestAnimationFrame(tick);

  if (document.body) scan();
  else document.addEventListener("DOMContentLoaded", scan);
})();
