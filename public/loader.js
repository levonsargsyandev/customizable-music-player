/*
 * IndyPlayer pin/dock coordinator.
 *
 * The embed code IndyPlayerV2 hands out (see EmbedCodeButton.tsx) is a
 * completely normal iframe - paste it anywhere and it behaves exactly like
 * an embedded YouTube video: scrolls, clips, and lays out via ordinary CSS,
 * no JS involved. This script is the optional second half of that snippet.
 * It doesn't create, size, or manage that iframe at all - it just listens
 * for messages any IndyPlayer iframe on the page sends, discovering them
 * lazily (the first message from a given iframe's window is what registers
 * it - there's no DOM scan), and provides the one thing a normal iframe
 * embed can't do on its own: pinning a player to a small persistent control
 * bar that survives navigating to other pages of the same app, or
 * scrolling past wherever the iframe itself lives. A page that never
 * expects to use pinning doesn't need this script at all.
 *
 * How pinning works:
 *  - The iframe you were just looking at is never moved or reused for
 *    this. Moving a live cross-origin iframe to a new DOM parent is NOT
 *    safe - browsers can (and reliably do, under Chromium's
 *    site-isolation) throw away and reload its document when its position
 *    in the frame tree changes, which would kill playback. And since it's
 *    a completely normal, host-embedded iframe, it lives inside whatever
 *    page put it there - it gets removed (audio and all) the moment that
 *    page's own content unmounts, e.g. this host app's router navigating
 *    elsewhere. That's fine for an unpinned embed; it's exactly what
 *    pinning needs to survive.
 *  - So pinning creates a SEPARATE, dedicated, invisible iframe rooted at
 *    `document.body` instead (so nothing but explicitly unpinning ever
 *    removes it), tells it what to resume (track/position/volume) once
 *    it's loaded, and tells the original visible iframe to pause. The
 *    dock - a small bar this script builds directly out of plain DOM/CSS,
 *    not an iframe - is what actually displays and controls that dedicated
 *    session from then on; the original iframe just sits there paused,
 *    embedded normally on its own page, same as before pinning.
 *  - Only one player can be pinned at a time. Pinning a second player
 *    replaces the dedicated iframe entirely (stopping the first).
 *  - Only one embedded player plays at a time, across every normal embed
 *    AND the pinned session - each is its own isolated iframe with its own
 *    audio element, so starting playback in one tells every other managed
 *    iframe to pause.
 *
 * Safe to include on as many pages as you like - it self-guards against
 * running twice, and its state (which player is pinned) lives on `window`
 * for the browser tab's life, not tied to wherever this <script> tag
 * happened to be written.
 */
(function () {
  if (window.__indyplayerLoader) return;
  window.__indyplayerLoader = true;

  var MESSAGE_SOURCE = "indyplayer";
  var HOST_MESSAGE_SOURCE = "indyplayer-host";
  var EMBED_PATH = "/embed/";

  var currentScript = document.currentScript;
  var ORIGIN = currentScript ? new URL(currentScript.src, window.location.href).origin : window.location.origin;

  // contentWindow -> { playerId, iframe, state } for every normal,
  // host-embedded iframe heard from so far. Populated lazily by the message
  // handler below - never by scanning the DOM, since this script didn't
  // create any of these iframes, the host page did.
  var entries = new Map();
  // The dedicated, hidden, body-level session backing the dock - null
  // whenever nothing is pinned. Deliberately never in `entries`: it isn't
  // discovered via a message from a pre-existing host-embedded iframe, it's
  // created by startPinned below.
  var pinned = null;
  var dockPosition = "bottom";
  var dockEl = null;

  function findIframeElementForWindow(win) {
    // Deliberately not filtered by a `src^="..."` attribute selector: that
    // matches the literal HTML string a host wrote, not the resolved URL,
    // so it would silently miss a relative src, a protocol-relative one
    // (`//host/embed/id`), or any other equally-valid way of writing the
    // same URL. Matching every iframe's actual `contentWindow` reference
    // instead is exact regardless of how the tag was written, and this
    // only ever runs once per newly-discovered iframe (findEntry above
    // already short-circuits every iframe this script has already seen).
    var iframes = document.querySelectorAll("iframe");
    for (var i = 0; i < iframes.length; i++) {
      if (iframes[i].contentWindow === win) return iframes[i];
    }
    return null;
  }

  function findEntry(win) {
    if (pinned && pinned.iframe.contentWindow === win) return pinned;
    return entries.get(win) || null;
  }

  // Called opportunistically (there's no per-frame loop left to do this on
  // a schedule) whenever a message arrives - entries.size is always small
  // in practice, and this is what keeps a removed host embed's slot from
  // sitting around forever holding a dead `contentWindow` reference (which
  // would throw once posted to, since a detached iframe's contentWindow
  // becomes null).
  function pruneDisconnected() {
    entries.forEach(function (entry, win) {
      if (!entry.iframe.isConnected) entries.delete(win);
    });
  }

  function everyEntry() {
    var all = Array.from(entries.values());
    if (pinned) all.push(pinned);
    return all;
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
      stopPinned();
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
    if (!pinned) return;
    pinned.iframe.contentWindow.postMessage(
      { source: HOST_MESSAGE_SOURCE, type: "command", command: command, value: value, playerId: pinned.playerId },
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

  // ---------- pin / unpin: a separate, dedicated iframe ----------

  // `resumeFrom` is the state snapshot the embed that requested pinning sent
  // along with its "pin" message (see EmbedRoot.tsx) - what the new
  // dedicated iframe needs to pick up where that one left off.
  function startPinned(playerId, resumeFrom) {
    if (pinned) {
      if (pinned.playerId === playerId) return; // already the pinned player
      stopPinned();
    }
    var iframe = document.createElement("iframe");
    iframe.src = ORIGIN + EMBED_PATH + encodeURIComponent(playerId);
    iframe.setAttribute("allow", "autoplay");
    // Invisible - it exists purely to hold a live, uninterrupted audio
    // session at document.body, immune to whatever page content mounts or
    // unmounts around it as the host app's router navigates. The dock is
    // the only thing anyone actually sees or clicks.
    iframe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;border:0;opacity:0;pointer-events:none;";
    document.body.appendChild(iframe);
    pinned = { playerId: playerId, iframe: iframe, state: null, resumeFrom: resumeFrom, resumed: false };
    showDock();
  }

  function stopPinned() {
    if (!pinned) return;
    pinned.iframe.contentWindow.postMessage({ source: HOST_MESSAGE_SOURCE, type: "pause", playerId: pinned.playerId }, ORIGIN);
    pinned.iframe.remove();
    pinned = null;
    hideDock();
  }

  // ---------- message handling ----------

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN) return;
    var data = event.data;
    if (!data || data.source !== MESSAGE_SOURCE) return;

    pruneDisconnected();

    var entry = findEntry(event.source);
    if (!entry) {
      // First time hearing from this window. The dedicated pinned iframe
      // registers itself explicitly in startPinned above, so reaching here
      // means this is a normal, host-embedded iframe this script has never
      // seen before - find its actual DOM element (needed to set its
      // height, and to notice later if it's been removed).
      var iframeEl = findIframeElementForWindow(event.source);
      if (!iframeEl || !data.playerId) return;
      entry = { playerId: data.playerId, iframe: iframeEl, state: null };
      entries.set(event.source, entry);
    }

    if (data.type === "size") {
      // Never applied to the dedicated pinned iframe - it's deliberately
      // kept at 0x0/invisible, but EmbedRoot.tsx reports its real rendered
      // content height regardless of which kind of session it is.
      if (entry !== pinned) entry.iframe.style.height = data.height + "px";

      // The dedicated pinned iframe's first size report is also the first
      // sign of life it can give us - PlayerView has rendered, the store
      // is ready, so this is the moment to tell it what to resume. Can't
      // do this any earlier (e.g. at iframe creation): it needs its own
      // page loaded and its store initialized first.
      if (entry === pinned && !pinned.resumed) {
        pinned.resumed = true;
        var r = pinned.resumeFrom;
        if (r) {
          pinned.iframe.contentWindow.postMessage(
            {
              source: HOST_MESSAGE_SOURCE,
              type: "resume",
              playerId: pinned.playerId,
              trackIndex: r.trackIndex,
              currentTime: r.currentTime,
              volume: r.volume,
              isPlaying: r.isPlaying,
            },
            ORIGIN,
          );
        }
      }
      return;
    }

    if (data.type === "state") {
      entry.state = data.state;
      if (entry === pinned) renderDockState(data.state);
      return;
    }

    if (data.type === "pin") {
      // `entry` is always a normal, host-embedded iframe here - the
      // dedicated pinned iframe never sends this (see EmbedRoot.tsx: it
      // has no visible pin button of its own for a user to click, so its
      // own local pinned flag never becomes true). Hand off to a fresh
      // dedicated session rather than reusing this one: this iframe is a
      // normal nested child of wherever the host embedded it, so it can't
      // survive being moved to document.body, and surviving client-side
      // navigation needs exactly that. `data.state` is a snapshot taken
      // fresh at the moment the pin button was clicked (see
      // EmbedRoot.tsx) - not this entry's last periodic report, which
      // could be stale or (if pinned within the first 400ms of playing)
      // not exist yet at all.
      startPinned(entry.playerId, data.state);
      entry.iframe.contentWindow.postMessage({ source: HOST_MESSAGE_SOURCE, type: "pause", playerId: entry.playerId }, ORIGIN);
      entry.iframe.contentWindow.postMessage({ source: HOST_MESSAGE_SOURCE, type: "forceUnpin", playerId: entry.playerId }, ORIGIN);
      return;
    }

    // No "unpin" handling here on purpose. EmbedRoot.tsx's shared
    // pin-reporting effect still sends it (whenever its local pinned flag
    // isn't true, which - critically - includes right when the dedicated
    // pinned iframe above first mounts, since nothing in it ever has a
    // reason to set that flag true), but it's dead: the dock's own unpin
    // button calls stopPinned() directly. Actually acting on this message
    // would mean racing that mount-time report - which arrives right
    // around the same "size" report this file uses to trigger the resume
    // handoff - against actually wanting the new session to stay up.

    if (data.type === "playing") {
      everyEntry().forEach(function (other) {
        if (other === entry) return;
        if (!other.iframe.contentWindow) return; // pruneDisconnected runs per-message, not continuously
        other.iframe.contentWindow.postMessage({ source: HOST_MESSAGE_SOURCE, type: "pause", playerId: other.playerId }, ORIGIN);
      });
      return;
    }
  });
})();
