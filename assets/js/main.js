/* iWAM project page — top-nav scroll spy, hero dots, fade-ins, autoplaying videos (with pause buttons and
   per-clip playback speed), tabs, setting switch, copy button, lightbox for linked figures. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var each = function (sel, fn, root) { Array.prototype.forEach.call((root || document).querySelectorAll(sel), fn); };

  /* ------------------------------------------- Top nav: highlight section */
  function setupNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".topnav-links a[data-target]"));
    if (!links.length) return;
    var items = links.map(function (a) { return { a: a, el: document.getElementById(a.getAttribute("data-target")) }; })
                     .filter(function (t) { return t.el; });
    var current = null, ticking = false;
    function update() {
      ticking = false;
      var line = window.innerHeight * 0.3, active = null;
      items.forEach(function (t) { if (t.el.getBoundingClientRect().top - line <= 0) active = t; });
      // The last section is short and never reaches the line: at the bottom of the page, highlight it.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) active = items[items.length - 1];
      if (active === current) return;
      current = active;
      items.forEach(function (t) { t.a.classList.toggle("active", t === active); });
      // Keep the active link visible when the link row scrolls horizontally (phones).
      if (active) {
        var row = active.a.parentNode.parentNode, a = active.a;
        if (row.scrollWidth > row.clientWidth) {
          var left = a.offsetLeft - (row.clientWidth - a.offsetWidth) / 2;
          row.scrollTo({ left: Math.max(0, left), behavior: reduceMotion ? "auto" : "smooth" });
        }
      }
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ------------------------------ Hero videos: swipe dots (phones only, via CSS) */
  function setupHeroDots() {
    var row = document.querySelector(".hero-videos"), dots = document.querySelector(".hero-dots");
    if (!row || !dots) return;
    var items = Array.prototype.slice.call(row.querySelectorAll(".hero-video"));
    if (items.length < 2) return;
    function centerOf(it) {
      return it.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft + it.clientWidth / 2;
    }
    var btns = items.map(function (it, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "hero-dot";
      b.setAttribute("aria-label", "Show video " + (i + 1) + " of " + items.length);
      b.addEventListener("click", function () {
        row.scrollTo({ left: centerOf(it) - row.clientWidth / 2, behavior: reduceMotion ? "auto" : "smooth" });
      });
      dots.appendChild(b);
      return b;
    });
    var queued = false;
    function update() {
      queued = false;
      var mid = row.scrollLeft + row.clientWidth / 2, best = 0, bestD = Infinity;
      items.forEach(function (it, i) { var d = Math.abs(centerOf(it) - mid); if (d < bestD) { bestD = d; best = i; } });
      btns.forEach(function (b, i) {
        b.classList.toggle("active", i === best);
        b.setAttribute("aria-current", i === best ? "true" : "false");
      });
    }
    row.addEventListener("scroll", function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------------------------------------------- Fade content in on scroll */
  function setupFadeIn() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); } });
    }, { threshold: 0.08, rootMargin: "0px 0px -40px 0px" });
    each(".section-body > *:not(script):not(style), .section-title", function (el) {
      // Anything already on screen at load stays visible (no flash).
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      el.classList.add("fade-in");
      io.observe(el);
    });
  }

  /* ------------------------- Playback speed: <video data-rate="2"> plays at 2× */
  // The files are recorded at 1×. The rate is set again whenever the clip loads or plays, because loading resets
  // it, and this also covers a reduced-motion visitor who starts the clip with the browser controls.
  function setupRates() {
    each("video[data-rate]", function (v) {
      var r = parseFloat(v.getAttribute("data-rate"));
      if (!(r > 0)) return;
      function apply() {
        if (v.defaultPlaybackRate !== r) v.defaultPlaybackRate = r;
        if (v.playbackRate !== r) v.playbackRate = r;
      }
      apply();
      v.addEventListener("loadedmetadata", apply);
      v.addEventListener("play", apply);
    });
  }

  /* --------------------------------------- Videos: play only while visible */
  var stillVideos = reduceMotion || !("IntersectionObserver" in window);
  // Without autoplay, clips get browser controls and load their metadata, but only once they are shown
  // (clips in a hidden tab or setting load nothing).
  function showControls(root) {
    each("video[data-autoplay]", function (v) {
      v.setAttribute("controls", "");
      if (v.preload === "none" && !v.closest("[hidden]")) v.preload = "metadata";
    }, root);
  }
  // A tab or setting was hidden: pause its clips (not counted as the visitor pausing them).
  function pauseIn(root) {
    each("video", function (v) { if (!v.paused) { v.dataset.autoPaused = "1"; v.pause(); } }, root);
  }

  function setupVideos() {
    var vids = document.querySelectorAll("video[data-autoplay]");
    if (!vids.length) return;
    each("video[data-autoplay]", addEndState);
    if (stillVideos) { showControls(document); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) {
          if (v.dataset.userPaused === "1" || v.ended) return;
          if (v.preload === "none") v.preload = "auto";
          var p = v.play();
          if (p && typeof p.catch === "function") p.catch(function () {});
        } else if (!v.paused) {
          v.dataset.autoPaused = "1";
          v.pause();
        }
      });
    }, { threshold: 0.35 });
    each("video[data-autoplay]", function (v) {
      v.muted = true;
      v.loop = true;            // every clip replays continuously, like the animations
      v.addEventListener("pause", function () {
        if (v.dataset.autoPaused === "1") { v.dataset.autoPaused = ""; return; }
        if (!document.hidden && v.currentTime > 0 && !v.ended) v.dataset.userPaused = "1";
      });
      v.addEventListener("play", function () { v.dataset.userPaused = ""; });
      if (!v.hasAttribute("controls")) addToggle(v);
      io.observe(v);
    });
  }

  // Mark the end of a recording without implying that the task succeeded.
  function addEndState(v) {
    var status = document.createElement("span");
    status.className = "video-end-state";
    status.textContent = v.closest(".showcase, .imagine") ? "End of rollout" : "End of video";
    status.setAttribute("role", "status");
    status.hidden = true;
    v.parentNode.appendChild(status);
    function sync() { status.hidden = !v.ended; }
    v.addEventListener("ended", sync);
    v.addEventListener("play", sync);
    v.addEventListener("seeked", sync);
  }

  // Videos hold their final frame until the visitor explicitly replays them.
  function addToggle(v) {
    var frame = v.parentNode;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "video-toggle";
    b.innerHTML = '<svg class="i-pause" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.6v9H2.5zM6.9 1.5h2.6v9H6.9z"/></svg>' +
                  '<svg class="i-play" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.2 10.6 6 3 10.8z"/></svg><span class="video-control-label"></span>';
    function sync() {
      b.classList.toggle("is-paused", v.paused);
      b.classList.toggle("is-user-paused", v.dataset.userPaused === "1" || v.ended);
      b.setAttribute("aria-label", v.ended ? "Replay video" : v.paused ? "Play video" : "Pause video");
      b.querySelector(".video-control-label").textContent = v.ended ? "Replay" : v.paused ? "Play" : "Pause";
    }
    b.addEventListener("click", function () {
      if (v.paused) {
        if (v.ended) v.currentTime = 0;
        if (v.preload === "none") v.preload = "auto";
        var p = v.play();
        if (p && typeof p.catch === "function") p.catch(function () {});
      } else {
        v.dataset.autoPaused = "";
        v.dataset.userPaused = "1";
        v.pause();
      }
    });
    v.addEventListener("play", sync);
    v.addEventListener("pause", sync);
    v.addEventListener("ended", sync);
    sync();
    frame.appendChild(b);
  }

  /* ------------------------------------------------------------------ Tabs */
  function setupTabs() {
    each("[data-tabs]", function (root) {
      var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]')).filter(function (tab) {
        return tab.closest("[data-tabs]") === root;
      });
      function select(tab, focus) {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute("aria-selected", on ? "true" : "false");
          t.tabIndex = on ? 0 : -1;
          var panel = document.getElementById(t.getAttribute("aria-controls"));
          if (!panel) return;
          panel.hidden = !on;
          if (!on) pauseIn(panel);
          else if (stillVideos) showControls(panel);
        });
        if (focus) tab.focus();
      }
      tabs.forEach(function (tab, i) {
        tab.addEventListener("click", function () { select(tab, false); });
        tab.addEventListener("keydown", function (e) {
          var j = null;
          if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
          else if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
          else if (e.key === "Home") j = 0;
          else if (e.key === "End") j = tabs.length - 1;
          if (j !== null) { e.preventDefault(); select(tabs[j], true); }
        });
      });
    });
  }

  /* ------------------- Setting switch ("Real robot | Simulation", compare-rows.html) */
  // Shows one set of rows at a time. The other sets stay hidden, so their clips neither load nor play; the clips
  // of the set shown start once they are on screen (the video observer above).
  function setupSwitches() {
    each("[data-switch]", function (root) {
      var buttons = Array.prototype.slice.call(root.querySelectorAll(".view-switch button"));
      function show(btn) {
        buttons.forEach(function (b) {
          var on = b === btn, set = document.getElementById(b.getAttribute("aria-controls"));
          b.setAttribute("aria-pressed", on ? "true" : "false");
          if (!set) return;
          set.hidden = !on;
          if (!on) pauseIn(set);
          else if (stillVideos) showControls(set);
        });
      }
      buttons.forEach(function (b) {
        b.addEventListener("click", function () { if (b.getAttribute("aria-pressed") !== "true") show(b); });
      });
    });
  }

  /* ------------------------------------------------- Copy-BibTeX button */
  function setupCopy() {
    each(".citation-box", function (box) {
      var pre = box.querySelector("pre");
      if (!pre) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "Copy";
      btn.addEventListener("click", function () {
        var text = pre.innerText.replace(/\s+$/, "") + "\n";
        var done = function () { btn.textContent = "Copied!"; setTimeout(function () { btn.textContent = "Copy"; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
        else { fallbackCopy(text); done(); }
      });
      box.appendChild(btn);
    });
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* ------------------------------- Lightbox (figure.html images; built on first use) */
  function setupLightbox() {
    if (!document.querySelector("a[data-lightbox]")) return;
    var box = null, img = null;
    function close() { box.hidden = true; img.removeAttribute("src"); document.body.style.overflow = ""; }
    function open(href, alt) {
      if (!box) {
        box = document.createElement("div");
        box.className = "lightbox";
        box.innerHTML = '<button class="lightbox-close" type="button" aria-label="Close">×</button>';
        img = document.createElement("img");
        box.appendChild(img);
        box.addEventListener("click", close);
        document.body.appendChild(box);
      }
      img.src = href;
      img.alt = alt;
      box.hidden = false;
      document.body.style.overflow = "hidden";
      box.querySelector(".lightbox-close").focus();
    }
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[data-lightbox]");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var inner = a.querySelector("img");
      open(a.getAttribute("href"), inner ? inner.alt : "");
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && box && !box.hidden) close(); });
  }

  // Printing: native video controls would print over the clips; remove them for the printout only.
  function setupPrint() {
    var hidden = [];
    window.addEventListener("beforeprint", function () {
      hidden = Array.prototype.slice.call(document.querySelectorAll("video[controls]"));
      hidden.forEach(function (v) { v.removeAttribute("controls"); });
    });
    window.addEventListener("afterprint", function () {
      hidden.forEach(function (v) { v.setAttribute("controls", ""); });
      hidden = [];
    });
  }

  function init() {
    setupNav();
    setupHeroDots();
    setupFadeIn();
    setupRates();
    setupVideos();
    setupTabs();
    setupSwitches();
    setupCopy();
    setupLightbox();
    setupPrint();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
