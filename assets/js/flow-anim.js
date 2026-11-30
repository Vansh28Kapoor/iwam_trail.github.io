/* iWAM project page: the two animation widgets.
 *
 *   #anim-flow      "From noise to a future"                (_includes/anim-flow-space.html, 5 steps)
 *   #anim-pipeline  "Where the policy's features come from" (_includes/anim-pipeline.html, 3 tabs:
 *                   FastWAM, IDM, iWAM; each plays a Training and an Inference panel together, side by side,
 *                   stacked on phones)
 *
 * The words people read (title, captions, step names, screen-reader text) live in the two includes.
 * This file draws each picture into the include's <svg> (geometry, the few short SVG labels, motion)
 * and runs the player: autoplay while the widget is >= 40% visible, pause off-screen, step pills,
 * play/pause, arrow keys. Image URLs come from the <image data-img="..."> elements in each SVG's
 * <defs> (they already carry the site's base URL). Self-contained: no libraries, no math rendering.
 *
 * Test hooks: ?flowstep=N (1-5), ?pipeline=fastwam|idm|iwam (or 1-3), &static=1 (end states, no autoplay),
 *   window.iwamAnim = { flow:     { go(n), play(), pause(), seek(ms), state() },
 *                       pipeline: { go(name | n), play(), pause(), seek(ms), state() } }   (n is 1-based)
 * prefers-reduced-motion behaves like static=1.
 */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var QUERY = new URLSearchParams(window.location.search);
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var STATIC = QUERY.get("static") === "1" || REDUCED;
  var LOOP_HOLD = 1500;    // ms a finished animation stays up before it replays
  var NARROW_BELOW = 760;  // stage width (CSS px) under which the stacked layout is drawn (phones, tablets in portrait);
                           // a widget can pick its own layouts instead (def.layoutFor, used by the pipeline widget)

  // Colours of the flow widget (A). The pipeline widget (B) has its own: TONES and NEUTRAL in section B.
  var C = {
    text: "#1a1a2e", text2: "#4a4a6a", border: "#e5e7eb", soft: "#f8f9fa",
    link: "#c9cdd6", tick: "#d5d8e0", brand: "#a3214f",
    c2n: "#2f6db3", n2c: "#c27c17", n2cInk: "#975c0c",   // *Ink: darker shade for text (WCAG AA on white)
    act: "#cf5d4c", actSoft: "#fcece9", actInk: "#a5402f",
    ok: "#16a34a", okInk: "#15803d", bad: "#dc2626"
  };

  /* ------------------------------------------------------------------ small helpers */

  function mk(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }

  // Text label; "\n" makes extra lines. o = { cls, a (anchor), fs, fill, weight }
  function label(parent, x, y, s, o) {
    o = o || {};
    var t = mk("text", {
      x: x, y: y, "class": "a-t" + (o.cls ? " " + o.cls : ""),
      "text-anchor": o.a || "start", "font-size": o.fs
    }, parent);
    if (o.fill) t.style.fill = o.fill;          // inline style: beats the .a-t colour in anim.css
    if (o.weight) t.style.fontWeight = o.weight;
    setLines(t, s);
    return t;
  }
  function setLines(t, s) {
    s = String(s);
    if (t._s === s) return;
    t._s = s;
    while (t.firstChild) t.removeChild(t.firstChild);
    if (s.indexOf("\n") < 0) { t.textContent = s; return; }
    var x = t.getAttribute("x");
    s.split("\n").forEach(function (line, i) {
      var sp = mk("tspan", { x: x, dy: i ? "1.22em" : 0 }, t);
      sp.textContent = line;
    });
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function toArr(list) { return Array.prototype.slice.call(list); }

  var E = {
    io: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    sine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; },
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
    lin: function (t) { return t; },
    back: function (t) { var c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  };

  // Opacity on an element, a node wrapper ({e}) or an array of them. Cached to avoid needless style writes.
  function op(target, v) {
    if (!target) return;
    if (Array.isArray(target)) { for (var i = 0; i < target.length; i++) op(target[i], v); return; }
    var e = target.e || target;
    v = v <= 0.002 ? 0 : v >= 0.998 ? 1 : Math.round(v * 1000) / 1000;
    if (e._op === v) return;
    e._op = v;
    e.style.opacity = v;
    e.style.visibility = v === 0 ? "hidden" : "";
  }

  // Wrapper for a positioned group: translate + rotate + scale (all through `transform`).
  function N(e, x, y) { this.e = e; this.x = x || 0; this.y = y || 0; this.s = 1; this.r = 0; this.apply(); }
  N.prototype.apply = function () {
    var t = "translate(" + r1(this.x) + " " + r1(this.y) + ")";
    if (this.r) t += " rotate(" + r1(this.r) + ")";
    if (this.s !== 1) t += " scale(" + (Math.round(this.s * 1000) / 1000) + ")";
    if (this._t !== t) { this._t = t; this.e.setAttribute("transform", t); }
    return this;
  };
  N.prototype.to = function (x, y) { this.x = x; this.y = y; return this.apply(); };
  N.prototype.scale = function (s) { this.s = s; return this.apply(); };

  /* A path with an arc-length lookup table: particles travel along it at even speed and it can be
     "drawn" progressively with stroke-dashoffset. Only absolute M / L / Q / C commands are used. */
  function samplePath(d) {
    var tok = d.replace(/,/g, " ").trim().split(/\s+/), i = 0, cmd = "M", pts = [], x = 0, y = 0;
    function n() { return parseFloat(tok[i++]); }
    while (i < tok.length) {
      if (/^[MLQC]$/.test(tok[i])) cmd = tok[i++];
      var k, t, u;
      if (cmd === "M") { x = n(); y = n(); pts.push([x, y]); cmd = "L"; }
      else if (cmd === "L") { x = n(); y = n(); pts.push([x, y]); }
      else if (cmd === "Q") {
        var qx = n(), qy = n(), qx2 = n(), qy2 = n(), qx0 = x, qy0 = y;
        for (k = 1; k <= 48; k++) {
          t = k / 48; u = 1 - t;
          pts.push([u * u * qx0 + 2 * u * t * qx + t * t * qx2, u * u * qy0 + 2 * u * t * qy + t * t * qy2]);
        }
        x = qx2; y = qy2;
      } else if (cmd === "C") {
        var c1x = n(), c1y = n(), c2x = n(), c2y = n(), cx2 = n(), cy2 = n(), cx0 = x, cy0 = y;
        for (k = 1; k <= 64; k++) {
          t = k / 64; u = 1 - t;
          pts.push([u * u * u * cx0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * cx2,
                    u * u * u * cy0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * cy2]);
        }
        x = cx2; y = cy2;
      } else { i++; }
    }
    return pts;
  }

  function Track(parent, d, attrs) {
    var pts = samplePath(d), cum = [0], L = 0;
    for (var i = 1; i < pts.length; i++) {
      L += Math.sqrt(Math.pow(pts[i][0] - pts[i - 1][0], 2) + Math.pow(pts[i][1] - pts[i - 1][1], 2));
      cum.push(L);
    }
    this.pts = pts; this.cum = cum; this.len = L || 1; this.d = d;
    if (parent) {
      this.e = mk("path", Object.assign({ d: d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, attrs || {}), parent);
      this.dash = this.len + 2;
      this.e.style.strokeDasharray = r1(this.dash) + " " + r1(this.dash + 4);
      this.f = -1;
      this.draw(0);
    }
  }
  Track.prototype.pt = function (f) {
    var target = clamp01(f) * this.len, cum = this.cum, lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (cum[mid] < target) lo = mid; else hi = mid; }
    var seg = (cum[hi] - cum[lo]) || 1, u = clamp01((target - cum[lo]) / seg), a = this.pts[lo], b = this.pts[hi];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  };
  Track.prototype.angle = function (f) {
    var a = this.pt(Math.max(0, f - 0.02)), b = this.pt(Math.min(1, f + 0.02));
    return Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
  };
  Track.prototype.draw = function (f) {
    f = clamp01(f);
    if (f === this.f) return;
    this.f = f;
    this.e.style.strokeDashoffset = f <= 0 ? r1(this.dash + 2) : r1(this.dash * (1 - f));
    if (this.head) op(this.head, clamp01((f - 0.9) / 0.1));
  };
  // Arrowhead at the end of a drawn path (fades in as the path completes).
  Track.prototype.addHead = function (parent, color, size) {
    var s = size || 1, g = mk("g", {}, parent), p = this.pt(1);
    mk("path", { d: "M " + (-11 * s) + " " + (-6.5 * s) + " L 1 0 L " + (-11 * s) + " " + (6.5 * s) + " Z", fill: color }, g);
    var n = new N(g, p[0], p[1]); n.r = this.angle(0.995); n.apply();
    this.head = n; op(n, 0);
    return this;
  };

  /* ------------------------------------------------------------------ timeline
     A step is a list of tweens with absolute start times. Rendering at time T applies, in start order,
     every tween that has started (finished ones at p = 1), so playing forward and jumping to any
     time give the same picture. */
  function Timeline() { this.items = []; this.dur = 0; }
  Timeline.prototype.add = function (at, dur, fn, ease) {
    this.items.push({ at: at, dur: Math.max(0, dur), fn: fn, ease: ease || E.io, n: this.items.length });
    if (at + dur > this.dur) this.dur = at + dur;
    return this;
  };
  Timeline.prototype.set = function (at, fn) { return this.add(at, 0, function () { fn(); }, E.lin); };
  Timeline.prototype.sort = function () {
    this.items.sort(function (a, b) { return a.at - b.at || a.n - b.n; });
    return this;
  };
  Timeline.prototype.render = function (T) {
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i];
      if (it.at > T) break;
      var p = it.dur ? Math.min(1, (T - it.at) / it.dur) : 1;
      it.fn(it.ease(p));
    }
  };
  Timeline.prototype.fade = function (target, from, to, at, dur, ease) {
    return this.add(at, dur, function (p) { op(target, lerp(from, to, p)); }, ease || E.sine);
  };
  Timeline.prototype.draw = function (track, at, dur, from, to, ease) {
    from = from || 0; to = to === undefined ? 1 : to;
    return this.add(at, dur, function (p) { track.draw(lerp(from, to, p)); }, ease);
  };
  Timeline.prototype.travel = function (node, track, at, dur, from, to, ease) {
    from = from || 0; to = to === undefined ? 1 : to;
    return this.add(at, dur, function (p) { var q = track.pt(lerp(from, to, p)); node.to(q[0], q[1]); }, ease);
  };
  // Appear with a small overshoot (scale + opacity).
  Timeline.prototype.pop = function (node, at, dur) {
    return this.add(at, dur || 450, function (p) { node.scale(lerp(0.6, 1, p)); op(node, clamp01(p * 2.5)); }, E.back);
  };
  // A soft flash: opacity 0 -> peak -> 0.
  Timeline.prototype.pulse = function (target, at, dur, peak) {
    return this.add(at, dur, function (p) { op(target, (peak || 1) * Math.sin(Math.PI * p)); }, E.lin);
  };
  // Scale bump 1 -> 1 + k -> 1.
  Timeline.prototype.bump = function (node, at, dur, k) {
    return this.add(at, dur, function (p) { node.scale(1 + (k || 0.12) * Math.sin(Math.PI * p)); }, E.lin);
  };

  /* ------------------------------------------------------------------ shared SVG pieces */

  // Moving dot with a soft glow.
  function particle(parent, color, r) {
    var g = mk("g", { "class": "a-particle" }, parent);
    mk("circle", { r: r * 2.2, fill: color, opacity: 0.16 }, g);
    mk("circle", { r: r, fill: color, stroke: "#fff", "stroke-width": Math.max(1.5, r * 0.3) }, g);
    var n = new N(g, 0, 0);
    op(n, 0);
    return n;
  }

  // Rounded pill with text. o = { fs, h, padX, fill, stroke, color, anchor: "start"|"middle"|"end", weight }
  function chip(w, parent, x, y, text, o) {
    o = o || {};
    var g = mk("g", { "class": "a-chip" }, parent);
    var n = new N(g, x, y);
    var fs = o.fs || 16, h = o.h || Math.round(fs * 1.75);
    n.rect = mk("rect", { y: -h / 2, height: h, rx: h / 2, fill: o.fill || "#fff", stroke: o.stroke || "none", "stroke-width": o.stroke ? 1.3 : 0 }, g);
    n.t = mk("text", { y: Math.round(fs * 0.36), "class": "a-t", "font-size": fs, "text-anchor": "middle" }, g);
    n.t.style.fill = o.color || C.text;
    n.t.style.fontWeight = o.weight || 650;
    n.t.textContent = text;
    n.fs = fs; n.padX = o.padX || Math.round(fs * 0.8); n.anchor = o.anchor || "middle"; n.minW = o.minW || 0;
    n.fit = function () {
      var tw = 0;
      try { tw = n.t.getComputedTextLength(); } catch (err) { tw = 0; }
      if (!tw) tw = n.t.textContent.length * n.fs * 0.56;
      var W = Math.max(n.minW, tw + 2 * n.padX), x0 = n.anchor === "start" ? 0 : n.anchor === "end" ? -W : -W / 2;
      n.rect.setAttribute("x", r1(x0)); n.rect.setAttribute("width", r1(W));
      n.t.setAttribute("x", r1(x0 + W / 2));
      n.w = W;
    };
    n.text = function (s) { if (n.t.textContent !== s) { n.t.textContent = s; n.fit(); } };
    n.fit();
    w.chips.push(n);
    return n;
  }

  /* A video clip: a stack of frames (back to front) with optional named image layers per frame
     (e.g. a noise overlay that can fade) and a caption band on the front frame.
     o = { cx, cy, w, h, off, r, frames: [{layer: imgKey, ...}, ...], band, bandH, bfs, bpad (band text inset, default 10) } */
  function clip(w, parent, o) {
    var g = mk("g", { "class": "a-clip" }, parent);
    var n = new N(g, o.cx, o.cy);
    var k = o.frames.length, r = o.r || 7, off = o.off || 0;
    n.layers = {};
    n.w = o.w; n.h = o.h;
    for (var i = 0; i < k; i++) {
      var d = (k - 1 - i) * off, fx = -o.w / 2 + d, fy = -o.h / 2 - d;
      var id = w.uid("clip");
      var cp = mk("clipPath", { id: id }, w.defs);
      mk("rect", { x: fx, y: fy, width: o.w, height: o.h, rx: r }, cp);
      var fg = mk("g", { "clip-path": "url(#" + id + ")" }, g);
      mk("rect", { x: fx, y: fy, width: o.w, height: o.h, fill: "#dfe2e8" }, fg);
      var frame = o.frames[i];
      Object.keys(frame).forEach(function (name) {
        var im = mk("image", { href: w.url(frame[name]), x: fx, y: fy, width: o.w, height: o.h, preserveAspectRatio: "xMidYMid slice" }, fg);
        (n.layers[name] = n.layers[name] || []).push(im);
      });
      if (i === k - 1 && o.band !== undefined) {
        var bh = o.bandH || 28;
        n.band = mk("g", {}, fg);
        mk("rect", { x: fx, y: fy + o.h - bh, width: o.w, height: bh, fill: "rgba(16,18,32,0.64)" }, n.band);
        n.bandText = label(n.band, fx + (o.bpad || 10), fy + o.h - bh / 2 + (o.bfs || 16) * 0.36, o.band, { cls: "a-band", fs: o.bfs || 16 });
      }
      mk("rect", { x: fx + 0.5, y: fy + 0.5, width: o.w - 1, height: o.h - 1, rx: r, "class": "a-clip-edge" }, g);
    }
    // front-frame geometry, for rings
    n.fx = -o.w / 2; n.fy = -o.h / 2; n.rad = r;
    n.ring = function (color, width, pad) {
      pad = pad === undefined ? 5 : pad;
      var e = mk("rect", {
        x: n.fx - pad, y: n.fy - pad, width: o.w + 2 * pad, height: o.h + 2 * pad, rx: r + pad, fill: "none",
        stroke: color, "stroke-width": width || 3
      }, g);
      op(e, 0);
      return e;
    };
    return n;
  }

  function link(parent, d, color, width, head) {
    var g = mk("g", {}, parent);
    mk("path", { d: d, fill: "none", stroke: color || C.link, "stroke-width": width || 2, "stroke-linecap": "round" }, g);
    if (head) {
      var tr = new Track(null, d), q = tr.pt(1), hg = mk("g", {}, g);
      mk("path", { d: "M -10 -6 L 1 0 L -10 6 Z", fill: color || C.link }, hg);
      var hn = new N(hg, q[0], q[1]); hn.r = tr.angle(0.99); hn.apply();
    }
    return g;
  }

  function seeded(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ player */

  function Widget(root, def) {
    var self = this;
    this.root = root; this.def = def;
    this.svg = root.querySelector("svg.anim-svg");
    this.stage = root.querySelector(".anim-stage");
    this.capsWrap = root.querySelector(".anim-captions");
    this.caps = toArr(root.querySelectorAll(".anim-cap"));
    this.pills = toArr(root.querySelectorAll(".anim-pill"));
    this.playBtn = root.querySelector(".anim-play");
    if (this.playBtn) {
      this.playLabel = document.createElement("span");
      this.playLabel.className = "anim-control-label";
      this.playBtn.appendChild(this.playLabel);
    }
    this.n = def.steps.length;
    this.idx = 0; this.T = 0; this.tl = null; this.S = null; this.layout = null;
    this.auto = !STATIC; this.frozen = false; this.visible = false; this.raf = 0; this.last = 0; this.endDrawn = false;
    this.uidN = 0; this.chips = [];
    this.urls = {};
    toArr(this.svg.querySelectorAll("defs [data-img]")).forEach(function (im) {
      self.urls[im.getAttribute("data-img")] = im.getAttribute("href") || im.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    });
    this.tick = this.tick.bind(this);
    root.classList.add("is-ready");
    if (STATIC) root.classList.add("is-static");
    this.relayout(true);
    this.prepare(def.startStep ? def.startStep() : 0);
    this.T = STATIC ? this.tl.dur : 0;
    this.tl.render(this.T);
    this.chrome();
    this.bind();
  }

  Widget.prototype.uid = function (p) { return "an-" + this.def.key + "-" + p + "-" + (++this.uidN); };
  Widget.prototype.url = function (key) { return this.urls[key] || ""; };

  Widget.prototype.relayout = function (force) {
    var width = this.stage.clientWidth || 960;
    var name = this.def.layoutFor ? this.def.layoutFor(width) : width < NARROW_BELOW ? "narrow" : "wide";
    if (!force && name === this.layout) return;
    this.layout = name;
    this.root.classList.toggle("is-narrow", name === "narrow");
    var G = this.def.layouts[name];
    var context = this.svg.querySelector(".flow-context");
    var contextScale = G.vb[0] < 500 ? Math.min(1, G.vb[0] / 460) : 0.56 * G.vb[0] / 460;   // 56% of the width, top right
    var contextHeight = context ? 128 * contextScale + 8 : 0;
    this.svg.setAttribute("viewBox", "0 " + -contextHeight + " " + G.vb[0] + " " + (G.vb[1] + contextHeight));
    if (context) context.setAttribute("transform", "translate(" + (G.vb[0] - 460 * contextScale) + " " + (-contextHeight + 8) + ") scale(" + contextScale + ")");
    if (this.scene) this.svg.removeChild(this.scene);
    if (this.defs) this.svg.removeChild(this.defs);
    this.defs = mk("defs", { "class": "a-jsdefs" }, this.svg);
    this.scene = mk("g", { "class": "a-scene" }, this.svg);
    this.chips = [];
    this.S = this.def.build(this, G);
    if (this.tl) {             // redraw the current step at the current time on the new geometry
      var T = this.T;
      this.prepare(this.idx);
      this.T = T;
      this.tl.render(Math.min(T, this.tl.dur));
    }
  };

  Widget.prototype.refit = function () { this.chips.forEach(function (c) { c.fit(); }); };

  Widget.prototype.prepare = function (i) {
    this.idx = i;
    this.def.reset(this.S);
    var tl = new Timeline();
    this.def.steps[i](this.S, tl);
    this.tl = tl.sort();
    this.endDrawn = false;
  };

  Widget.prototype.go = function (i, animate) {
    i = ((i % this.n) + this.n) % this.n;
    this.cancel();
    this.prepare(i);
    this.T = animate ? 0 : this.tl.dur;
    this.tl.render(this.T);
    this.chrome();
    if (animate) this.run();
  };

  Widget.prototype.run = function () {
    if (this.raf || !this.visible || this.frozen) return;
    this.last = 0;
    this.raf = window.requestAnimationFrame(this.tick);
  };
  Widget.prototype.cancel = function () {
    if (this.raf) window.cancelAnimationFrame(this.raf);
    this.raf = 0;
  };
  Widget.prototype.tick = function (now) {
    this.raf = 0;
    if (!this.visible || this.frozen) return;
    var dt = this.last ? Math.min(1000, now - this.last) : 0;   // real-time pace, even on slow devices
    this.last = now;
    this.T += dt;
    var dur = this.tl.dur;
    // Loop: hold the finished picture briefly, then play again from the start.
    if (this.T >= dur + LOOP_HOLD) { this.go(this.idx, true); return; }
    if (this.T < dur) { this.tl.render(this.T); this.endDrawn = false; }
    else if (!this.endDrawn) { this.tl.render(dur); this.endDrawn = true; }
    this.progress(this.auto ? Math.min(1, this.T / dur) : 0);
    this.raf = window.requestAnimationFrame(this.tick);
  };

  Widget.prototype.progress = function (p) {
    var pill = this.pills[this.idx], bar = pill && pill.querySelector(".anim-pill-bar");
    if (!bar) return;
    var v = "scaleX(" + (Math.round(clamp01(p) * 1000) / 1000) + ")";
    if (bar._t !== v) { bar._t = v; bar.style.transform = v; }
  };

  Widget.prototype.chrome = function () {
    var i = this.idx;
    this.caps.forEach(function (c, j) { c.classList.toggle("is-active", j === i); });
    this.pills.forEach(function (p, j) {
      p.setAttribute("aria-pressed", j === i ? "true" : "false");
      var bar = p.querySelector(".anim-pill-bar");
      if (bar && j !== i) { bar._t = "scaleX(0)"; bar.style.transform = "scaleX(0)"; }
    });
    var cap = this.caps[i];
    if (cap) this.svg.setAttribute("aria-label", cap.getAttribute("data-aria") || cap.textContent.trim());
    if (this.playBtn) {
      this.playBtn.classList.toggle("is-playing", this.auto);
      this.playBtn.setAttribute("aria-label", this.auto ? "Pause animation" : this.T >= this.tl.dur ? "Replay animation" : "Play animation");
      this.playLabel.textContent = this.auto ? "Pause" : this.T >= this.tl.dur ? "Replay" : "Play";
    }
    // Announce caption changes when the reader moves through the steps, not on every autoplay advance.
    if (this.capsWrap) this.capsWrap.setAttribute("aria-live", this.auto ? "off" : "polite");
    this.root.setAttribute("data-step", String(i + 1));
    if (!this.auto) this.progress(0);
  };

  Widget.prototype.user = function (i) {      // a click on a pill / an arrow key / the API
    this.auto = !STATIC; this.frozen = false;
    this.go(i, !STATIC);
  };
  Widget.prototype.play = function () {
    if (STATIC) return;
    this.auto = true; this.frozen = false;
    if (this.T >= this.tl.dur) this.go(this.idx, true);
    else { this.chrome(); this.run(); }
  };
  Widget.prototype.pause = function () {
    this.auto = false; this.frozen = true;
    this.cancel();
    this.chrome();
  };
  Widget.prototype.seek = function (ms) {     // test hook: freeze the current step at time ms
    this.auto = false; this.frozen = true;
    this.cancel();
    this.prepare(this.idx);
    this.T = Math.max(0, ms);
    this.tl.render(Math.min(this.T, this.tl.dur));
    this.chrome();
    return this.tl.dur;
  };
  Widget.prototype.setVisible = function (v) {
    if (v === this.visible) return;
    this.visible = v;
    if (v) this.run(); else this.cancel();
  };

  Widget.prototype.bind = function () {
    var self = this;
    // Printing: draw the current step finished (a widget never scrolled into view sits at T = 0), then put it back.
    window.addEventListener("beforeprint", function () { self.tl.render(self.tl.dur); });
    window.addEventListener("afterprint", function () { self.tl.render(Math.min(self.T, self.tl.dur)); });
    this.pills.forEach(function (p, i) { p.addEventListener("click", function () { self.user(i); }); });
    if (this.playBtn) this.playBtn.addEventListener("click", function () { if (self.auto) self.pause(); else self.play(); });
    var controls = this.root.querySelector(".anim-controls");
    if (controls) controls.addEventListener("keydown", function (e) {
      var k = e.key, i = self.idx;
      if (k === "ArrowRight" || k === "ArrowDown") i = Math.min(self.n - 1, i + 1);
      else if (k === "ArrowLeft" || k === "ArrowUp") i = Math.max(0, i - 1);
      else if (k === "Home") i = 0;
      else if (k === "End") i = self.n - 1;
      else return;
      e.preventDefault();
      self.user(i);
      if (self.pills[i]) self.pills[i].focus();
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var r = en.intersectionRatio;
          if (en.isIntersecting && r >= 0.4) self.setVisible(true);
          else if (!en.isIntersecting || r < 0.05) self.setVisible(false);
        });
      }, { threshold: [0, 0.05, 0.4, 0.6, 0.8] }).observe(this.root);
    } else {
      this.setVisible(true);
    }
    // Time spent in a background tab never counts: stop the clock while the page is hidden.
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) self.cancel(); else self.run();
    });
    if ("ResizeObserver" in window) new ResizeObserver(function () { self.relayout(false); }).observe(this.stage);
    else window.addEventListener("resize", function () { self.relayout(false); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { self.refit(); });
  };

  Widget.prototype.api = function (toIndex) {
    var self = this;
    return {
      go: function (x) { var i = toIndex(x); if (i >= 0 && i < self.n) self.user(i); return self.idx + 1; },
      play: function () { self.play(); },
      pause: function () { self.pause(); },
      seek: function (ms) { return self.seek(ms); },
      state: function () {
        return { step: self.idx + 1, t: Math.round(self.T), dur: Math.round(self.tl.dur), auto: self.auto,
                 frozen: self.frozen, visible: self.visible, layout: self.layout };
      }
    };
  };

  /* ==================================================================== A. flow space */

  var FLOW_TXT = {
    noise: "noise prior",
    futA: "closes at the hinge", futB: "squeezes the arms", mean: "all futures, blended",
    demo: "demonstration",
    c2n: "future → noise", n2c: "noise → future",   // no pass count on future -> noise: it is not always one pass
    itsNoise: "its noise", ownNoise: "its own noise", randNoise: "random noise",
    feats: "what the policy reads", ask: "Which future should the policy follow?",
    match: "matches demonstrated actions", mismatch: "different future, different actions",
    axisNoise: "noise", axisFuture: "future"
  };

  var FLOW_LAYOUTS = {
    wide: {
      vb: [960, 500], fs: 20, sfs: 27,
      counter: { x: 480, y: 32, pip: 16, pr: 5.5, fs: 20, h: 40 },
      cloud: { cx: 776, cy: 246, rx: 150, ry: 118, n: 270, seed: 7 },
      cloudLabel: { x: 776, y: 398, a: "middle" },
      s: { A: [716, 198], B: [818, 292] }, sr: 8,
      card: { w: 284, h: 160, off: 10, r: 8, bandH: 40, bfs: 26 },
      fut: { A: [170, 100], B: [170, 346] },
      mean: [170, 223], meanS: 0.4,
      curve: { A: "M 716 198 C 540 224 480 100 322 100", B: "M 818 292 C 640 274 480 346 322 346" },
      one: { A: "M 716 198 L 300 223", B: "M 818 292 L 300 223" },
      jump: { A: "M 716 198 Q 540 98 322 104", B: "M 818 292 Q 580 372 322 346" },
      approx: { A: "M 716 198 Q 540 126 326 126", B: "M 818 292 Q 580 350 326 326" },
      obsFeat: [372, 223], ask: [520, 223],
      blue: "M 322 84 Q 520 -24 705 188",
      axis: null,
      demoChip: { x: 24, y: 23, a: "start", fs: 22 },
      c2n: { x: 530, y: 30, a: "middle" },
      n2c: { x: 556, y: 204, a: "middle" },
      feat: { x: 560, y: 212, fs: 17 },
      sLbl: { A: { x: 742, y: 174, a: "start" }, B: { x: 950, y: 362, a: "end" } },
      badge: { A: [312, 22], B: [312, 268] }, br: 15,
      verdict: { A: { x: 28, y: 218, a: "start" }, B: { x: 28, y: 464, a: "start" } },
      vfs: 25
    },
    narrow: {
      vb: [400, 600], fs: 17, sfs: 16,
      counter: { x: 200, y: 24, pip: 13, pr: 4.5, fs: 17, h: 34 },
      cloud: { cx: 200, cy: 160, rx: 172, ry: 70, n: 160, seed: 7 },
      cloudLabel: { x: 200, y: 78, a: "middle" },
      s: { A: [156, 150], B: [248, 174] }, sr: 7,
      card: { w: 176, h: 99, off: 8, r: 7, bandH: 27, bfs: 15 },
      fut: { A: [100, 498], B: [300, 498] },
      mean: [200, 326], meanS: 0.78,
      curve: { A: "M 156 150 C 188 244 100 336 104 432", B: "M 248 174 C 206 262 304 338 304 432" },
      one: { A: "M 156 150 L 199 280", B: "M 248 174 L 201 280" },
      jump: { A: "M 156 150 Q 104 292 104 432", B: "M 248 174 Q 306 300 304 432" },
      approx: { A: "M 156 150 Q 116 292 126 430", B: "M 248 174 Q 294 300 282 430" },
      obsFeat: [200, 392], ask: [200, 300],
      blue: "M 94 432 Q 300 318 162 160",
      axis: null,
      demoChip: { x: 20, y: 512, a: "start", fs: 13 },
      c2n: { x: 236, y: 318, a: "start", t: "future → noise" },
      n2c: { x: 120, y: 232, a: "end", t: "noise → future" },
      feat: { x: 114, y: 300, fs: 14 },
      sLbl: { A: { x: 172, y: 128, a: "start" }, B: { x: 262, y: 200, a: "start" } },
      badge: { A: [176, 462], B: [376, 462] }, br: 12,
      verdict: { A: { x: 100, y: 572, a: "middle", t: "matches the\ndemonstrated actions" }, B: { x: 300, y: 572, a: "middle", t: "different future,\ndifferent actions" } },
      vfs: 15
    }
  };

  function buildFlow(w, G) {
    var S = { G: G, w: w }, root = w.scene, T = FLOW_TXT;
    var lBack = mk("g", {}, root), lCurves = mk("g", {}, root), lTrails = mk("g", {}, root),
        lCards = mk("g", {}, root), lMarks = mk("g", {}, root), lParts = mk("g", {}, root), lTop = mk("g", {}, root);

    // flow-direction axis (wide only): "noise" on the right, "future" on the left
    if (G.axis) {
      var ax = G.axis;
      link(lBack, "M " + ax.x0 + " " + ax.y + " L " + ax.x1 + " " + ax.y, "#d9dce3", 1.6, true);
      label(lBack, ax.lx0, ax.y + 6, T.axisNoise, { cls: "a-tm", fs: ax.fs });
      label(lBack, ax.lx1, ax.y + 6, T.axisFuture, { cls: "a-tm", fs: ax.fs });
    }

    // noise prior: the box diagrams' oval (alignment diagram), or the original soft cloud
    var cl = G.cloud, boxStyle = !!(w.def && w.def.key === "flowalign");
    if (boxStyle) {
      S.cloudLabel = noisePrior(lBack, cl.cx, cl.cy + 6, G.vb[0] >= 500 ? 1.7 : 1.1).nameLabel;
    } else {
      var gid = w.uid("cloud"), grad = mk("radialGradient", { id: gid }, w.defs);
      mk("stop", { offset: "0%", "stop-color": "#eceef4", "stop-opacity": 1 }, grad);
      mk("stop", { offset: "70%", "stop-color": "#f3f4f8", "stop-opacity": 0.8 }, grad);
      mk("stop", { offset: "100%", "stop-color": "#ffffff", "stop-opacity": 0 }, grad);
      mk("ellipse", { cx: cl.cx, cy: cl.cy, rx: cl.rx * 1.12, ry: cl.ry * 1.12, fill: "url(#" + gid + ")" }, lBack);
      var rnd = seeded(cl.seed), tints = ["#8d93a8", "#9aa1b6", "#b7a0a6", "#9fb3c9", "#a7bca4", "#7f8599"];
      var dots = mk("g", {}, lBack), made = 0, guard = 0;
      while (made < cl.n && guard++ < cl.n * 6) {
        var u1 = rnd() || 1e-6, u2 = rnd(), rad = Math.sqrt(-2 * Math.log(u1));
        var gx = rad * Math.cos(2 * Math.PI * u2) * 0.46, gy = rad * Math.sin(2 * Math.PI * u2) * 0.46;
        if (gx * gx + gy * gy > 1) continue;
        mk("circle", { cx: r1(cl.cx + gx * cl.rx), cy: r1(cl.cy + gy * cl.ry), r: r1(1.3 + rnd() * 2), fill: tints[Math.floor(rnd() * tints.length)], opacity: r1(0.3 + rnd() * 0.45) }, dots);
        made++;
      }
      S.cloudLabel = label(lBack, G.cloudLabel.x, G.cloudLabel.y, T.noise, { cls: "a-t2", a: G.cloudLabel.a, fs: G.fs });
    }

    // flow paths (many small steps) with 8 hop marks
    S.curve = {}; S.ticks = {}; S.trail = {}; S.one = {}; S.jump = {}; S.approx = {};
    ["A", "B"].forEach(function (k) {
      S.curve[k] = new Track(lCurves, G.curve[k], { stroke: "#d6d9e1", "stroke-width": 2 });
      S.curve[k].draw(1);
      S.ticks[k] = [];
      for (var h = 1; h < 8; h++) {
        var q = S.curve[k].pt(h / 8), tg = mk("g", {}, lCurves);
        mk("circle", { cx: r1(q[0]), cy: r1(q[1]), r: G.sr * 0.5, fill: C.tick }, tg);
        var on = mk("circle", { cx: r1(q[0]), cy: r1(q[1]), r: G.sr * 0.5, fill: C.n2c }, tg);
        S.ticks[k].push({ g: tg, on: on });
      }
      S.trail[k] = new Track(lTrails, G.curve[k], { stroke: C.n2c, "stroke-width": 3.5, opacity: 0.9 }).addHead(lTrails, C.n2c);
      S.one[k] = new Track(lTrails, G.one[k], { stroke: C.n2c, "stroke-width": 3.5, opacity: 0.9 }).addHead(lTrails, C.n2c);
      S.jump[k] = w.def && w.def.key === "flowalign"
        ? diagramArrow(lTrails, G.jump[k], C.n2c, 5, 1.75)
        : new Track(lTrails, G.jump[k], { stroke: C.n2c, "stroke-width": 3.5, opacity: 0.9 }).addHead(lTrails, C.n2c);
      S.approx[k] = new Track(lTrails, G.approx[k], { stroke: C.n2c, "stroke-width": 3.5, opacity: 0.9 }).addHead(lTrails, C.n2c);
    });
    S.glow = mk("path", { d: G.jump.A, fill: "none", stroke: C.n2c, "stroke-width": w.def && w.def.key === "flowalign" ? 0 : 16, "stroke-linecap": "round" }, lTrails);
    lTrails.insertBefore(S.glow, lTrails.firstChild);
    var bluePath = G.blue;
    if (w.def && w.def.key === "flowalign") {
      // Keep the arrowhead outside the noise marker, and separate the two paths at the frame.
      var coords = bluePath.split(" "), n = coords.length;
      var dx = +coords[n - 2] - G.s.A[0], dy = +coords[n - 1] - G.s.A[1];
      var clearance = (G.sr + 13) / Math.sqrt(dx * dx + dy * dy);
      coords[n - 2] = r1(G.s.A[0] + dx * clearance);
      coords[n - 1] = r1(G.s.A[1] + dy * clearance);
      if (G.vb[0] < 500) coords[1] = G.fut.A[0] + 28;
      bluePath = coords.join(" ");
    }
    S.blue = w.def && w.def.key === "flowalign"
      ? diagramArrow(lTrails, bluePath, C.c2n, 5, 1.75)
      : new Track(lTrails, G.blue, { stroke: C.c2n, "stroke-width": 3.5 }).addHead(lTrails, C.c2n);
    S.okTrail = new Track(lTrails, G.jump.A, { stroke: C.ok, "stroke-width": 3.5 }).addHead(lTrails, C.ok);
    S.badTrail = w.def && w.def.key === "flowalign"
      ? diagramArrow(lTrails, G.jump.B, C.bad, 5, 1.75)
      : new Track(lTrails, G.jump.B, { stroke: C.bad, "stroke-width": 3.5 }).addHead(lTrails, C.bad);

    // possible futures from the tongs round-trip clip (A: the demonstration, closing at the tongs' hinge;
    // B: generated from random noise, squeezing the arms shut) and the blurry average
    var cd = G.card;
    function futClip(c, frames, band, scale) {
      var n = clip(w, lCards, { cx: c[0], cy: c[1], w: cd.w, h: cd.h, off: cd.off, r: cd.r, frames: frames, band: band, bandH: cd.bandH, bfs: cd.bfs });
      if (scale) n.scale(scale);
      return n;
    }
    S.futA = futClip(G.fut.A, [{ img: "fut3" }, { img: "fut2" }], T.futA);
    S.futB = futClip(G.fut.B, [{ img: "alt2" }, { img: "alt1" }], T.futB);
    S.mean = futClip(G.mean, [{ img: "mean" }], T.mean, G.meanS);
    S.ringA = S.futA.ring(C.n2c); S.ringB = S.futB.ring(C.n2c); S.ringM = S.mean.ring(C.n2c);
    S.ringDemo = S.futA.ring(C.brand); S.ringOk = S.futA.ring(C.ok); S.ringBad = S.futB.ring(C.bad);

    // markers on top of the cards
    var dc = G.demoChip;
    S.demoChip = chip(w, lMarks, dc.x, dc.y, T.demo, { fs: dc.fs, fill: C.brand, color: "#fff", anchor: dc.a, weight: 700 });
    S.lblC2N = label(lMarks, G.c2n.x, G.c2n.y, G.c2n.t || T.c2n, { cls: "a-halo", a: G.c2n.a, fs: G.sfs, fill: C.c2n, weight: 700 });
    S.lblN2C = label(lMarks, G.n2c.x, G.n2c.y, G.n2c.t || T.n2c, { cls: "a-halo", a: G.n2c.a, fs: G.sfs, fill: C.n2cInk, weight: 700 });
    S.chipFeat = chip(w, lMarks, G.feat.x, G.feat.y, T.feats, { fs: G.feat.fs, fill: C.actSoft, stroke: C.act, color: C.actInk, anchor: G.feat.a || "middle" });
    S.chipAsk = chip(w, lMarks, G.ask[0], G.ask[1], T.ask, { fs: G.feat.fs + 1, fill: "#fff", stroke: C.text, color: C.text, anchor: "middle", weight: 700 });
    function badge(c, color, glyph) {
      var g = mk("g", {}, lMarks), n = new N(g, c[0], c[1]), br = G.br;
      mk("circle", { r: br, fill: color, stroke: "#fff", "stroke-width": 2.5 }, g);
      mk("path", { d: glyph, fill: "none", stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", transform: "scale(" + (br / 15) + ")" }, g);
      op(n, 0);
      return n;
    }
    S.badgeOk = badge(G.badge.A, C.ok, "M -6.5 0.5 L -2 5 L 7 -5");
    S.badgeBad = badge(G.badge.B, C.bad, "M -5 -5 L 5 5 M 5 -5 L -5 5");
    S.verdictA = label(lMarks, G.verdict.A.x, G.verdict.A.y, G.verdict.A.t || T.match, { a: G.verdict.A.a, fs: G.vfs, fill: C.okInk, weight: 700 });
    S.verdictB = label(lMarks, G.verdict.B.x, G.verdict.B.y, G.verdict.B.t || T.mismatch, { a: G.verdict.B.a, fs: G.vfs, fill: C.bad, weight: 700 });

    // the two noise samples
    S.sample = {};
    ["A", "B"].forEach(function (k) {
      var g = mk("g", {}, lParts), n = new N(g, G.s[k][0], G.s[k][1]);
      mk("circle", { r: G.sr, fill: "#fff", stroke: C.text, "stroke-width": 2.5 }, g);
      S.sample[k] = n;
    });
    var hg = mk("g", {}, lParts);
    S.halo = new N(hg, G.s.A[0], G.s.A[1]);
    mk("circle", { r: G.sr + 6, fill: "none", stroke: C.c2n, "stroke-width": 3 }, hg);
    mk("circle", { r: G.sr * 0.45, fill: C.c2n }, hg);
    S.lblIts = label(lParts, G.sLbl.A.x, G.sLbl.A.y, T.itsNoise, { cls: "a-halo", a: G.sLbl.A.a, fs: G.sfs, fill: C.c2n, weight: 700 });
    S.lblOwn = label(lParts, G.sLbl.A.x, G.sLbl.A.y, T.ownNoise, { cls: "a-halo", a: G.sLbl.A.a, fs: G.sfs, fill: C.c2n, weight: 700 });
    S.lblRand = label(lParts, G.sLbl.B.x, G.sLbl.B.y, T.randNoise, { cls: "a-halo", a: G.sLbl.B.a, fs: G.sfs, fill: C.text2, weight: 700 });

    // moving dots
    S.p = { A: particle(lParts, C.n2c, G.sr * 0.85), B: particle(lParts, C.n2c, G.sr * 0.85) };
    S.pBlue = particle(lParts, C.c2n, G.sr * 0.85);
    S.pOk = particle(lParts, C.ok, G.sr * 0.85);
    S.pBad = particle(lParts, C.bad, G.sr * 0.85);

    // pass counter: 8 pips + "N passes"
    var ct = G.counter, cg = mk("g", { "class": "a-counter" }, lTop);
    S.counter = new N(cg, ct.x, ct.y);
    var pipsW = 7 * ct.pip, W = pipsW + ct.fs * 5.6 + 44;
    mk("rect", { x: -W / 2, y: -ct.h / 2, width: W, height: ct.h, rx: ct.h / 2, fill: C.soft, stroke: C.border }, cg);
    S.pips = [];
    for (var pi = 0; pi < 8; pi++) {
      var px = -W / 2 + 20 + pi * ct.pip;
      mk("circle", { cx: px, cy: 0, r: ct.pr, fill: C.border }, cg);
      S.pips.push(mk("circle", { cx: px, cy: 0, r: ct.pr, fill: C.n2c }, cg));
    }
    S.countText = label(cg, -W / 2 + 20 + pipsW + 18, ct.fs * 0.36, "", { fs: ct.fs, weight: 700 });
    S.setCount = function (k) {
      for (var j = 0; j < 8; j++) op(S.pips[j], j < k ? 1 : 0);
      setLines(S.countText, k === 1 ? "1 pass" : k + " passes");
    };
    return S;
  }

  function resetFlow(S) {
    var G = S.G;
    op(S.cloudLabel, 1);
    op([S.curve.A.e, S.curve.B.e], 1);
    ["A", "B"].forEach(function (k) {
      S.ticks[k].forEach(function (t) { op(t.g, 0); op(t.on, 0); });
      S.trail[k].draw(0); S.one[k].draw(0); S.jump[k].draw(0); S.approx[k].draw(0);
      S.p[k].to(G.s[k][0], G.s[k][1]); S.p[k].scale(1); op(S.p[k], 0);
      op(S.sample[k], 1);
    });
    S.blue.draw(0); S.okTrail.draw(0); S.badTrail.draw(0); op(S.glow, 0);
    op([S.futA, S.futB], 0.32); op(S.mean, 0);
    op([S.ringA, S.ringB, S.ringM, S.ringDemo, S.ringOk, S.ringBad], 0);
    op([S.demoChip, S.lblC2N, S.lblN2C, S.chipFeat, S.verdictA, S.verdictB, S.lblIts, S.lblOwn, S.lblRand, S.halo], 0);
    S.chipFeat.to(G.feat.x, G.feat.y);
    op(S.chipAsk, 0); S.chipAsk.scale(1);
    S.chipFeat.scale(1); S.badgeOk.scale(1); S.badgeBad.scale(1);
    op([S.badgeOk, S.badgeBad, S.pBlue, S.pOk, S.pBad], 0);
    op(S.counter, 0); S.setCount(0);
  }

  // 1 · Many steps: 8 hops along each flow path, one full pass each.
  function flowMany(S, tl) {
    tl.set(0, function () {
      ["A", "B"].forEach(function (k) { S.ticks[k].forEach(function (t) { op(t.g, 1); }); });
      op(S.counter, 1); S.setCount(0);
    });
    tl.fade([S.p.A, S.p.B], 0, 1, 0, 250);
    var t0 = 350, hop = 420, gap = 120;
    for (var h = 1; h <= 8; h++) {
      (function (h) {
        var at = t0 + (h - 1) * (hop + gap);
        ["A", "B"].forEach(function (k) {
          tl.travel(S.p[k], S.curve[k], at, hop, (h - 1) / 8, h / 8);
          tl.draw(S.trail[k], at, hop, (h - 1) / 8, h / 8);
          if (h < 8) tl.fade(S.ticks[k][h - 1].on, 0, 1, at + hop - 80, 160);
        });
        tl.set(at, function () { S.setCount(h); });
      })(h);
    }
    var end = t0 + 7 * (hop + gap) + hop;
    tl.fade([S.futA, S.futB], 0.32, 1, end - 120, 600);
    tl.fade([S.ringA, S.ringB], 0, 1, end - 60, 500);
    tl.fade([S.p.A, S.p.B], 1, 0, end - 40, 300);
  }

  // 2 · One step: both samples land on the same blurry average.
  function flowOne(S, tl) {
    tl.set(0, function () { op(S.counter, 1); S.setCount(0); });
    tl.fade([S.curve.A.e, S.curve.B.e], 1, 0.45, 0, 400);
    tl.fade([S.p.A, S.p.B], 0, 1, 0, 250);
    ["A", "B"].forEach(function (k) {
      tl.travel(S.p[k], S.one[k], 350, 1000, 0, 1);
      tl.draw(S.one[k], 350, 1000);
    });
    tl.set(350, function () { S.setCount(1); });
    tl.fade(S.mean, 0, 1, 1200, 600);
    tl.fade(S.ringM, 0, 1, 1300, 500);
    tl.fade([S.p.A, S.p.B], 1, 0, 1320, 300);
  }

  // 3 · Flow map: one jump from each sample to its own future.
  function flowMap(S, tl) {
    tl.set(0, function () { op(S.counter, 1); S.setCount(0); });
    tl.fade([S.p.A, S.p.B], 0, 1, 0, 250);
    ["A", "B"].forEach(function (k) {
      tl.travel(S.p[k], S.jump[k], 350, 1000, 0, 1);
      tl.draw(S.jump[k], 350, 1000);
      tl.add(350, 1000, function (p) { S.p[k].scale(1 + 0.35 * Math.sin(Math.PI * p)); }, E.lin);
    });
    tl.set(350, function () { S.setCount(1); });
    tl.fade([S.futA, S.futB], 0.32, 1, 1220, 600);
    tl.fade([S.ringA, S.ringB], 0, 1, 1280, 500);
    tl.fade([S.p.A, S.p.B], 1, 0, 1330, 300);
  }

  // 4 · Both ways: demonstrated future -> its noise (blue), then back -> future (amber): the policy's features.
  function flowBoth(S, tl) {
    var G = S.G;
    tl.set(0, function () {
      op([S.curve.A.e, S.curve.B.e, S.cloudLabel], 0);
      op(S.futA, 1); op(S.futB, 0.18); op(S.sample.B, 0.25);
      var q = S.blue.pt(0); S.pBlue.to(q[0], q[1]);
    });
    tl.fade(S.demoChip, 0, 1, 100, 400);
    tl.fade(S.ringDemo, 0, 1, 100, 400);
    tl.fade(S.pBlue, 0, 1, 450, 200);
    tl.travel(S.pBlue, S.blue, 550, 1100);
    tl.draw(S.blue, 550, 1100);
    tl.fade(S.lblC2N, 0, 1, 850, 500);
    tl.fade(S.pBlue, 1, 0, 1600, 250);
    tl.fade(S.halo, 0, 1, 1550, 400);
    tl.fade(S.lblIts, 0, 1, 1600, 400);
    tl.set(1900, function () { S.p.A.to(G.s.A[0], G.s.A[1]); });
    tl.fade(S.p.A, 0, 1, 1950, 200);
    tl.travel(S.p.A, S.jump.A, 2050, 1100);
    tl.draw(S.jump.A, 2050, 1100);
    tl.fade(S.lblN2C, 0, 1, 2350, 500);
    tl.fade(S.p.A, 1, 0, 3100, 250);
    tl.fade(S.glow, 0, 0.2, 3100, 500);
    tl.pop(S.chipFeat, 3200, 500);
  }

  // 5 · Alignment: its own noise -> the demonstrated future (match); random noise -> a different future.
  function flowAlign(S, tl) {
    var G = S.G;
    tl.set(0, function () {
      op([S.curve.A.e, S.curve.B.e], 0.35); op(S.cloudLabel, 0);
      op(S.futA, 1); op(S.futB, 0.32);
      S.pOk.to(G.s.A[0], G.s.A[1]); S.pBad.to(G.s.B[0], G.s.B[1]);
    });
    tl.fade([S.demoChip, S.halo, S.lblOwn, S.lblRand], 0, 1, 0, 350);
    tl.fade(S.pOk, 0, 1, 350, 200);
    tl.travel(S.pOk, S.jump.A, 450, 950);
    tl.draw(S.okTrail, 450, 950);
    tl.fade(S.pOk, 1, 0, 1350, 250);
    tl.fade(S.ringOk, 0, 1, 1300, 400);
    tl.pop(S.badgeOk, 1350, 450);
    tl.fade(S.verdictA, 0, 1, 1450, 450);
    tl.fade(S.pBad, 0, 1, 1950, 200);
    tl.travel(S.pBad, S.jump.B, 2050, 950);
    tl.draw(S.badTrail, 2050, 950);
    tl.fade(S.pBad, 1, 0, 2950, 250);
    tl.fade(S.futB, 0.32, 1, 2900, 500);
    tl.fade(S.ringBad, 0, 1, 2900, 400);
    tl.pop(S.badgeBad, 2950, 450);
    tl.fade(S.verdictB, 0, 1, 3050, 450);
  }

  var FLOW = {
    key: "flow",
    layouts: FLOW_LAYOUTS,
    build: buildFlow,
    reset: resetFlow,
    steps: [flowMany, flowOne, flowMap, flowBoth, flowAlign],
    startStep: function () {
      var n = parseInt(QUERY.get("flowstep"), 10);
      return n >= 1 && n <= 5 ? n - 1 : 0;
    }
  };

  // A view of a timeline that starts at t0 and runs k times slower: lets one step play several beats in a row.
  function slowed(tl, t0, k) {
    var p = Object.create(Timeline.prototype);
    p.add = function (at, dur, fn, ease) { tl.add(t0 + at * k, dur * k, fn, ease); return p; };
    return p;
  }
  // Test hook: ?flowstep=N opens both on step N (1-based), when they have one.
  function flowStart(def) {
    return function () { var n = parseInt(QUERY.get("flowstep"), 10); return n >= 1 && n <= def.steps.length ? n - 1 : 0; };
  }
  // These two introductions show the policy's input and target before introducing noise recovery.
  // Outcomes are illustrative images, not a video-generation step in the inference path.
  var REQUIREMENT_LAYOUTS = { wide: { vb: [560, 412] } };

  function requirementBox(parent, x, y, width, title, detail, color) {
    var g = mk("g", {}, parent);
    var rect = mk("rect", { x: x, y: y, width: width, height: 76, rx: 10, fill: "#f8f9fa", stroke: color || C.border, "stroke-width": 2 }, g);
    var heading = label(g, x + width / 2, y + 29, title, { a: "middle", fs: 21, weight: 700 });
    var sub = label(g, x + width / 2, y + 57, detail, { a: "middle", fs: 19, fill: C.text2 });
    return { e: g, rect: rect, title: heading, detail: sub };
  }

  function requirementFuture(w, x, y, key, title, detail) {
    var g = mk("g", {}, w.scene);
    mk("image", { href: w.url(key), x: x, y: y, width: 216, height: 108.5 }, g);
    var border = mk("rect", { x: x, y: y, width: 216, height: 108.5, rx: 2, fill: "none", stroke: C.border, "stroke-width": 3 }, g);
    label(g, x + 108, y + 136, title, { a: "middle", fs: 21, weight: 700 });
    label(g, x + 108, y + 160, detail, { a: "middle", fs: 20, fill: C.text2 });
    return { e: g, border: border };
  }

  function diagramArrow(parent, path, color, width, size) {
    width = width || 2.5; size = size || 1;
    var track = new Track(parent, path, { stroke: color, "stroke-width": width });
    var end = track.pt(1), g = mk("g", {}, parent);
    mk("path", { d: "M " + (-7 * size) + " " + (-4 * size) + " L 0 0 L " + (-7 * size) + " " + (4 * size), fill: "none", stroke: color,
      "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
    track.head = new N(g, end[0], end[1]);
    track.head.r = track.angle(1);
    track.head.apply();
    op(track.head, 0);
    return track;
  }

  // Requirement 1, on the same geometry as the other box diagrams (futures on the left, policy on the right):
  // one observation can lead to two futures; observation features alone leave the policy undecided; adding the
  // features of one future selects that future's actions (A in blue, B in amber).
  function buildSpecificity(w) {
    var S = {}, GREY = "#c9cdd6";
    S.phase = label(w.scene, 280, 27, "", { a: "middle", fs: 20, fill: C.brand, weight: 700 });   // 20, not 22: the third heading is long
    var root = w.scene;
    S.futureA = miniFuture(w, root, 24, 44, "fut2", "Future A");
    S.futureB = miniFuture(w, root, 24, 186, "alt1", "Future B");
    S.input = requirementBox(root, 300, 50, 244, "Observation + history", "features", C.text2);
    S.policy = requirementBox(root, 300, 176, 244, "Action policy", "", C.act);
    S.leadA = diagramArrow(root, "M 292 80 L 228 80", C.text2);
    S.leadB = diagramArrow(root, "M 292 100 L 268 100 Q 262 100 262 106 L 262 222 Q 262 228 256 228 L 228 228", C.text2);
    S.leadLbl = label(root, 258, 70, "leads to", { a: "middle", fs: 15, fill: C.text2 });
    S.inputArrow = diagramArrow(root, "M 422 134 L 422 168", C.text2);
    S.out = diagramArrow(root, "M 422 260 L 422 282", C.text2);
    S.tokNone = tokenRow(root, 422, 302, GREY);
    S.tokA = tokenRow(root, 422, 302, C.c2n);
    S.tokB = tokenRow(root, 422, 302, C.n2c);
    S.outLbl = label(root, 422, 337, "", { a: "middle", fs: 19, weight: 700 });
    S.featA = diagramArrow(root, "M 222 120 L 268 120 Q 274 120 274 126 L 274 194 Q 274 200 280 200 L 292 200", C.c2n, 3);
    S.featB = diagramArrow(root, "M 222 228 L 292 228", C.n2c, 3);
    S.lblA = label(root, 266, 160, "features", { a: "end", fs: 15, fill: C.c2n, weight: 700 });
    S.lblB = label(root, 257, 218, "features", { a: "middle", fs: 15, fill: C.n2cInk, weight: 700 });
    return S;
  }

  function resetSpecificity(S) {
    setLines(S.phase, "1. One observation can lead to multiple futures");
    setLines(S.policy.detail, "");
    setLines(S.outLbl, "Actions for A or B?");
    S.futureA.border.setAttribute("stroke", C.c2n);
    S.futureB.border.setAttribute("stroke", C.n2c);
    [S.leadA, S.leadB, S.inputArrow, S.out, S.featA, S.featB].forEach(function (t) { t.draw(0); op(t.e, 1); });
    op([S.futureA, S.futureB], 0.25); op(S.policy, 0.3);
    op([S.leadLbl, S.tokNone, S.tokA, S.tokB, S.outLbl, S.lblA, S.lblB], 0);
  }

  function explainSpecificity(S, tl) {
    // 1 · the same observation can continue as A or as B
    tl.draw(S.leadA, 300, 700); tl.draw(S.leadB, 300, 900);
    tl.fade(S.leadLbl, 0, 1, 400, 400);
    tl.fade([S.futureA, S.futureB], 0.25, 1, 1000, 450);

    // 2 · observation features are the same for both: the policy cannot choose
    tl.set(4500, function () {
      setLines(S.phase, "2. Observation features alone cannot tell them apart");
      setLines(S.policy.detail, "Which future?");
    });
    tl.fade(S.policy, 0.3, 1, 4500, 400);
    tl.draw(S.inputArrow, 4800, 500);
    tl.draw(S.out, 5500, 350);
    tl.fade([S.tokNone, S.outLbl], 0, 1, 5800, 450);

    // 3 · add the features of future A: the policy follows A
    tl.fade([S.tokNone, S.outLbl, S.leadLbl], 1, 0, 9300, 250);
    tl.fade([S.leadA.e, S.leadA.head, S.leadB.e, S.leadB.head], 1, 0, 9300, 250);
    tl.set(9600, function () {
      setLines(S.phase, "3. Conditioning on a specific future resolves ambiguity");
      setLines(S.policy.detail, "Follows future A");
      setLines(S.outLbl, "Actions for A");
    });
    tl.fade(S.futureB, 1, 0.25, 9600, 400);
    tl.draw(S.featA, 9800, 900);
    tl.fade(S.lblA, 0, 1, 10000, 400);
    tl.fade([S.tokA, S.outLbl], 0, 1, 10800, 450);

    // ... or of future B: it follows B
    tl.fade([S.featA.e, S.featA.head, S.lblA, S.tokA, S.outLbl], 1, 0, 13800, 250);
    tl.set(14050, function () {
      setLines(S.policy.detail, "Follows future B");
      setLines(S.outLbl, "Actions for B");
    });
    tl.fade(S.futureA, 1, 0.25, 14050, 400);
    tl.fade(S.futureB, 0.25, 1, 14050, 400);
    tl.draw(S.featB, 14300, 700);
    tl.fade(S.lblB, 0, 1, 14400, 400);
    tl.fade([S.tokB, S.outLbl], 0, 1, 15100, 450);
    tl.set(18500, function () {});
  }

  // Like the other box diagrams, the alignment diagram keeps one layout and scales down on phones.
  function flowLayout() { return "wide"; }
  var SLOW = 1.3;

  // Requirement 2 in one run. First the problem: a random sample from the prior leads to a future other than the
  // demonstrated one (a mismatch). Then the fix: the demonstration maps to its own noise and back (what the policy
  // reads, a match).
  function flowAlignAll(S, tl) {
    var G = S.G, a = slowed(tl, 0, SLOW);
    tl.set(0, function () {
      op([S.curve.A.e, S.curve.B.e], 0);
      op(S.futA, 1); op(S.futB, 0.32); op(S.sample.A, 0.3);
      S.pBad.to(G.s.B[0], G.s.B[1]);
      var q = S.blue.pt(0); S.pBlue.to(q[0], q[1]);
    });
    a.fade([S.demoChip, S.ringDemo], 0, 1, 100, 400);
    a.fade(S.lblRand, 0, 1, 500, 350);
    a.fade(S.pBad, 0, 1, 800, 200);
    a.travel(S.pBad, S.jump.B, 900, 950);
    a.draw(S.badTrail, 900, 950);
    a.fade(S.pBad, 1, 0, 1800, 250);
    a.fade(S.futB, 0.32, 1, 1750, 500);
    a.fade(S.ringBad, 0, 1, 1750, 400);
    a.pop(S.badgeBad, 1800, 450);
    a.fade(S.verdictB, 0, 1, 1900, 450);

    var t1 = 2350 * SLOW + 1500, b = slowed(tl, t1, SLOW);
    b.fade(S.sample.A, 0.3, 1, 0, 300);
    b.fade(S.pBlue, 0, 1, 0, 200);
    b.travel(S.pBlue, S.blue, 100, 1100);
    b.draw(S.blue, 100, 1100);
    b.fade(S.lblC2N, 0, 1, 400, 500);
    b.fade(S.pBlue, 1, 0, 1150, 250);
    b.fade(S.halo, 0, 1, 1100, 400);
    b.fade(S.lblOwn, 0, 1, 1150, 400);
    tl.set(t1 + 1450 * SLOW, function () { S.p.A.to(G.s.A[0], G.s.A[1]); });
    b.fade(S.p.A, 0, 1, 1500, 200);
    b.travel(S.p.A, S.jump.A, 1600, 1100);
    b.draw(S.jump.A, 1600, 1100);
    b.fade(S.lblN2C, 0, 1, 1900, 500);
    b.fade(S.p.A, 1, 0, 2650, 250);
    b.fade(S.glow, 0, 0.2, 2650, 500);
    b.fade(S.ringOk, 0, 1, 2900, 400);
    b.pop(S.badgeOk, 2950, 450);
    b.fade(S.verdictA, 0, 1, 3050, 450);
  }

  var FLOW_SPEC = { key: "flowspec", layoutFor: function () { return "wide"; }, layouts: { wide: { vb: [560, 352] } }, build: buildSpecificity, reset: resetSpecificity, steps: [explainSpecificity] };

  /* ---- Requirement 2 (future-action alignment) and "Meeting Requirement 1" (the flow map): two more box diagrams
     in the style of the specificity one. Words: phase lines, box and card titles below; screen-reader text in
     _includes/anim-requirement-alignment.html and _includes/anim-flow-map.html. ---- */

  function miniFuture(w, parent, x, y, key, title) {
    var g = mk("g", {}, parent), W = 190, H = 95;
    mk("image", { href: w.url(key), x: x, y: y, width: W, height: H, preserveAspectRatio: "xMidYMid slice" }, g);
    var border = mk("rect", { x: x, y: y, width: W, height: H, rx: 2, fill: "none", stroke: C.border, "stroke-width": 3 }, g);
    label(g, x + W / 2, y + H + 23, title, { a: "middle", fs: 19, weight: 700 });
    return { e: g, border: border };
  }

  // Five action tokens centred on cx.
  function tokenRow(parent, cx, y, color) {
    var g = mk("g", {}, parent), sz = 22, gap = 6, x0 = cx - (5 * sz + 4 * gap) / 2;
    for (var i = 0; i < 5; i++) mk("rect", { x: x0 + i * (sz + gap), y: y - sz / 2, width: sz, height: sz, rx: 4, fill: color }, g);
    return g;
  }

  // Requirement 2: a demonstration pairs a future with its actions. Features of that future make the policy's
  // prediction agree with the demonstrated actions; features of any other future make them conflict.
  function buildAlignReq(w) {
    var root = w.scene, S = {}, ACT = "#3d4459";
    S.phase = label(root, 280, 27, "", { a: "middle", fs: 22, fill: C.brand, weight: 700 });
    S.other = miniFuture(w, root, 24, 46, "alt1", "A different future");
    S.demo = miniFuture(w, root, 24, 236, "fut2", "Demonstrated future");
    S.policy = requirementBox(root, 334, 62, 188, "Action policy", "Predicts actions", C.act);
    S.pair = diagramArrow(root, "M 222 300 L 350 300", C.text2);
    S.pairLbl = label(root, 286, 290, "paired with", { a: "middle", fs: 17, fill: C.text2 });
    S.target = tokenRow(root, 428, 300, ACT);
    S.targetLbl = label(root, 428, 335, "Demonstrated actions", { a: "middle", fs: 19, weight: 700 });
    S.featOk = diagramArrow(root, "M 222 258 L 272 258 Q 278 258 278 252 L 278 120 Q 278 114 284 114 L 326 114", C.ok, 3);
    S.featBad = diagramArrow(root, "M 222 88 L 326 88", C.bad, 3);
    S.lblOk = label(root, 288, 158, "features", { fs: 17, fill: C.okInk, weight: 700 });
    S.lblBad = label(root, 274, 78, "features", { a: "middle", fs: 17, fill: C.bad, weight: 700 });
    S.out = diagramArrow(root, "M 428 142 L 428 176", C.text2);
    S.predOk = tokenRow(root, 428, 196, ACT);
    S.predBad = tokenRow(root, 428, 196, C.bad);
    S.predLbl = label(root, 428, 231, "Predicted actions", { a: "middle", fs: 19, weight: 700 });
    S.eq = label(root, 428, 271, "=", { a: "middle", fs: 34, fill: C.okInk, weight: 700 });
    S.neq = label(root, 428, 271, "≠", { a: "middle", fs: 34, fill: C.bad, weight: 700 });
    return S;
  }

  function resetAlignReq(S) {
    setLines(S.phase, "1. A demonstration pairs a future with its actions");
    S.demo.border.setAttribute("stroke", C.brand);
    S.other.border.setAttribute("stroke", C.border);
    [S.pair, S.featOk, S.featBad, S.out].forEach(function (t) { t.draw(0); op(t.e, 1); });
    op(S.other, 0.25); op(S.demo, 1);
    op([S.pairLbl, S.target, S.targetLbl, S.lblOk, S.lblBad, S.predOk, S.predBad, S.predLbl, S.eq, S.neq], 0);
  }

  function explainAlignReq(S, tl) {
    tl.draw(S.pair, 400, 700);
    tl.fade(S.pairLbl, 0, 1, 500, 400);
    tl.fade([S.target, S.targetLbl], 0, 1, 1000, 450);

    // Condition on the demonstrated future: the prediction can equal the target.
    tl.set(4500, function () {
      setLines(S.phase, "2. Features of that future fit the actions");
      S.demo.border.setAttribute("stroke", C.ok);
    });
    tl.draw(S.featOk, 4700, 1000);
    tl.fade(S.lblOk, 0, 1, 5000, 400);
    tl.draw(S.out, 5700, 400);
    tl.fade([S.predOk, S.predLbl], 0, 1, 6000, 450);
    tl.fade(S.eq, 0, 1, 6600, 400);

    // Condition on another future: the same target now contradicts what the policy sees.
    tl.fade([S.featOk.e, S.featOk.head, S.lblOk, S.predOk, S.eq], 1, 0, 10000, 300);
    tl.set(10300, function () {
      setLines(S.phase, "3. Features of a different future conflict");
      S.demo.border.setAttribute("stroke", C.brand);
      S.other.border.setAttribute("stroke", C.bad);
    });
    tl.fade(S.other, 0.25, 1, 10300, 400);
    tl.draw(S.featBad, 10700, 900);
    tl.fade(S.lblBad, 0, 1, 10900, 400);
    tl.fade(S.predBad, 0, 1, 11700, 450);
    tl.fade(S.neq, 0, 1, 12300, 400);
    tl.set(15500, function () {});
  }

  // The noise prior, drawn the same way in every box diagram: a soft cloud of dots with its name underneath.
  function noisePrior(root, cx, cy, k) {
    cx = cx || 488; cy = cy || 162; k = k || 1;
    var cloud = mk("g", {}, root), rnd = seeded(11), made = 0, guard = 0;
    mk("ellipse", { cx: cx, cy: cy, rx: 62 * k, ry: 78 * k, fill: "#f1f2f7" }, cloud);
    while (made < 70 && guard++ < 600) {
      var u1 = rnd() || 1e-6, u2 = rnd(), rad = Math.sqrt(-2 * Math.log(u1)) * 0.42;
      var gx = rad * Math.cos(2 * Math.PI * u2), gy = rad * Math.sin(2 * Math.PI * u2);
      if (gx * gx + gy * gy > 0.92) continue;
      mk("circle", { cx: r1(cx + gx * 62 * k), cy: r1(cy + gy * 78 * k), r: r1((1.4 + rnd() * 1.8) * k), fill: "#9aa1b6", opacity: r1(0.3 + rnd() * 0.4) }, cloud);
      made++;
    }
    cloud.nameLabel = label(cloud, cx, cy + 104 * k, "Noise prior", { a: "middle", fs: 19 * k, weight: 700 });
    return cloud;
  }
  function noiseSample(parent, x, y, color) {
    return mk("circle", { cx: x, cy: y, r: 7, fill: "#fff", stroke: color || C.text, "stroke-width": 2.5 }, parent);
  }

  // Meeting Requirement 2, on the same geometry as the flow-map diagram: random noise sends the flow map to a
  // different future (conflict); running the flow map in reverse on the demonstrated future recovers its noise;
  // a forward pass from that noise gives the policy features that match the demonstrated actions.
  function buildRecover(w) {
    var root = w.scene, S = {};
    S.phase = label(root, 280, 27, "", { a: "middle", fs: 22, fill: C.brand, weight: 700 });
    S.demo = miniFuture(w, root, 24, 44, "fut2", "Demonstrated future");
    S.other = miniFuture(w, root, 24, 186, "alt1", "A different future");
    noisePrior(root);
    S.map = requirementBox(root, 262, 124, 140, "Flow map", "", C.brand);
    S.randIn = diagramArrow(root, "M 490 192 L 410 174", C.bad, 3);
    S.randOut = diagramArrow(root, "M 254 176 L 228 214", C.bad, 3);
    S.revIn = diagramArrow(root, "M 228 100 L 254 136", C.c2n, 3);
    S.revOut = diagramArrow(root, "M 410 140 L 464 124", C.c2n, 3);
    S.fwdIn = diagramArrow(root, "M 466 140 L 410 156", C.brand, 3);
    S.feat = diagramArrow(root, "M 332 204 L 332 314", C.brand, 3);
    S.featLbl = label(root, 342, 296, "features", { fs: 17, fill: C.brand, weight: 700 });
    S.rand = mk("g", {}, root); noiseSample(S.rand, 500, 196, C.bad);
    label(S.rand, 488, 291, "random noise", { a: "middle", fs: 17, fill: C.bad, weight: 700 });
    S.rec = mk("g", {}, root); noiseSample(S.rec, 476, 130, C.c2n);
    label(S.rec, 488, 72, "recovered noise", { a: "middle", fs: 17, fill: C.c2n, weight: 700 });
    S.policy = requirementBox(root, 182, 322, 300, "Action policy", "Matches demonstrated actions", C.act);
    S.conclusion = label(root, 280, 399, "", { a: "middle", fs: 19, fill: C.text2 });
    return S;
  }

  function resetRecover(S) {
    setLines(S.phase, "1. Random noise can represent a different future");
    setLines(S.map.detail, "forward");
    setLines(S.conclusion, "Its features conflict with the demonstrated actions.");
    S.demo.border.setAttribute("stroke", C.brand);
    S.other.border.setAttribute("stroke", C.border);
    [S.randIn, S.randOut, S.revIn, S.revOut, S.fwdIn, S.feat].forEach(function (t) { t.draw(0); op(t.e, 1); });
    op(S.demo, 1); op(S.other, 0.25);
    op([S.rand, S.rec, S.featLbl, S.policy, S.conclusion], 0);
  }

  function explainRecover(S, tl) {
    tl.fade(S.rand, 0, 1, 200, 300);
    tl.draw(S.randIn, 600, 600);
    tl.draw(S.randOut, 1300, 600);
    tl.fade(S.other, 0.25, 1, 1700, 450);
    tl.set(1900, function () { S.other.border.setAttribute("stroke", C.bad); });
    tl.fade(S.conclusion, 0, 1, 2100, 450);

    // Reverse: the demonstrated future goes through the flow map to its own noise.
    tl.fade([S.randIn.e, S.randIn.head, S.randOut.e, S.randOut.head, S.rand, S.conclusion], 1, 0, 5200, 300);
    tl.fade(S.other, 1, 0.25, 5200, 300);
    tl.set(5500, function () {
      setLines(S.phase, "2. Run the flow map in reverse to recover the noise");
      setLines(S.map.detail, "reverse");
      setLines(S.conclusion, "This noise corresponds to the demonstrated future.");
      S.other.border.setAttribute("stroke", C.border);
    });
    tl.draw(S.revIn, 5700, 600);
    tl.draw(S.revOut, 6400, 600);
    tl.fade(S.rec, 0, 1, 6900, 400);
    tl.fade(S.conclusion, 0, 1, 7200, 450);

    // Forward from the recovered noise: features that match the demonstration.
    tl.fade(S.conclusion, 1, 0, 9800, 200);
    tl.fade([S.revIn.e, S.revIn.head, S.revOut.e, S.revOut.head], 1, 0.3, 10000, 400);
    tl.set(10000, function () {
      setLines(S.phase, "3. A forward pass from it gives aligned features");
      setLines(S.map.detail, "forward");
    });
    tl.draw(S.fwdIn, 10300, 600);
    tl.draw(S.feat, 11000, 800);
    tl.fade(S.featLbl, 0, 1, 11300, 400);
    tl.fade(S.policy, 0, 1, 11700, 450);
    tl.set(11800, function () { S.demo.border.setAttribute("stroke", C.ok); });
    tl.set(15000, function () {});
  }

  // Meeting Requirement 2 in the box-diagram style (same cards, noise prior, arrows and step line as the others),
  // keeping the original picture: random noise -> a different future (mismatch); the demonstrated future -> its
  // own noise (blue) -> back to the same future (amber, match). No pass counts on any arrow.
  function cornerBadge(parent, x, y, color, glyph) {
    var g = mk("g", { transform: "translate(" + x + " " + y + ")" }, parent);
    mk("circle", { r: 11, fill: color, stroke: "#fff", "stroke-width": 2.5 }, g);
    mk("path", { d: glyph, fill: "none", stroke: "#fff", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
    return g;
  }

  function buildOwnNoise(w) {
    var root = w.scene, S = {};
    S.phase = label(root, 280, 27, "", { a: "middle", fs: 22, fill: C.brand, weight: 700 });
    S.demo = miniFuture(w, root, 24, 44, "fut2", "Demonstrated future");
    S.other = miniFuture(w, root, 24, 186, "alt1", "A different future");
    noisePrior(root);
    S.red = diagramArrow(root, "M 492 201 Q 370 262 228 238", C.bad, 3);
    S.blue = diagramArrow(root, "M 222 86 Q 350 54 466 121", C.c2n, 3);
    S.amber = diagramArrow(root, "M 466 137 Q 350 120 228 118", C.n2c, 3);
    S.lblBlue = label(root, 336, 60, "future → noise", { a: "middle", fs: 16, fill: C.c2n, weight: 700 });
    S.lblAmber = label(root, 344, 148, "noise → future", { a: "middle", fs: 16, fill: C.n2cInk, weight: 700 });
    S.rand = mk("g", {}, root); noiseSample(S.rand, 500, 196, C.bad);
    label(S.rand, 488, 291, "random noise", { a: "middle", fs: 17, fill: C.bad, weight: 700 });
    S.own = mk("g", {}, root); noiseSample(S.own, 476, 130, C.c2n);
    label(S.own, 488, 72, "its own noise", { a: "middle", fs: 17, fill: C.c2n, weight: 700 });
    S.tick = cornerBadge(root, 214, 44, C.ok, "M -5 0.5 L -1.5 4 L 5.5 -4");
    S.cross = cornerBadge(root, 214, 186, C.bad, "M -4 -4 L 4 4 M 4 -4 L -4 4");
    return S;
  }

  function resetOwnNoise(S) {
    setLines(S.phase, "1. Random noise can lead to a different future");
    S.demo.border.setAttribute("stroke", C.brand);
    S.other.border.setAttribute("stroke", C.border);
    [S.red, S.blue, S.amber].forEach(function (t) { t.draw(0); op(t.e, 1); });
    op(S.demo, 1); op(S.other, 0.25);
    op([S.rand, S.own, S.lblBlue, S.lblAmber, S.tick, S.cross], 0);
  }

  function explainOwnNoise(S, tl) {
    var redParts = [S.red.e, S.red.head, S.rand, S.cross];
    tl.fade(S.rand, 0, 1, 200, 300);
    tl.draw(S.red, 600, 1000);
    tl.fade(S.other, 0.25, 1, 1400, 450);
    tl.set(1600, function () { S.other.border.setAttribute("stroke", C.bad); });
    tl.fade(S.cross, 0, 1, 1700, 350);

    // the demonstrated future goes back to its own noise
    tl.fade(redParts, 1, 0.3, 5000, 400);
    tl.fade(S.other, 1, 0.35, 5000, 400);
    tl.set(5300, function () { setLines(S.phase, "2. Recover the noise of the demonstrated future"); });
    tl.draw(S.blue, 5500, 1100);
    tl.fade(S.lblBlue, 0, 1, 5800, 400);
    tl.fade(S.own, 0, 1, 6500, 400);

    // forward from that noise: the same future again
    tl.set(8600, function () {
      setLines(S.phase, "3. This noise maps back to the same future");
    });
    tl.draw(S.amber, 8800, 1100);
    tl.fade(S.lblAmber, 0, 1, 9100, 400);
    tl.set(9900, function () { S.demo.border.setAttribute("stroke", C.ok); });
    tl.fade(S.tick, 0, 1, 9900, 350);
    // end on both outcomes side by side
    tl.fade(redParts, 0.3, 1, 12000, 400);
    tl.fade(S.other, 0.35, 1, 12000, 400);
    tl.set(15000, function () {});
  }

  // Meeting Requirement 1: the flow ODE takes each noise sample to one future in many small steps; the flow map
  // approximates that transport in one pass (its arrows land slightly off the ODE's end points); the policy reads
  // the features of that pass, and no video is generated.
  function buildFlowMapReq(w) {
    var root = w.scene, S = {}, ODE = "#9aa3b5";
    S.phase = label(root, 280, 27, "", { a: "middle", fs: 22, fill: C.brand, weight: 700 });
    S.futA = miniFuture(w, root, 24, 44, "fut2", "Future A");
    S.futB = miniFuture(w, root, 24, 186, "alt1", "Future B");

    noisePrior(root);

    // the ODE's paths, with small-step marks
    S.odeA = diagramArrow(root, "M 468 124 C 420 34 300 28 222 76", ODE);
    S.odeB = diagramArrow(root, "M 492 204 C 450 270 320 268 222 248", ODE);
    S.steps = mk("g", {}, root);
    [S.odeA, S.odeB].forEach(function (t) {
      for (var k = 1; k < 8; k++) { var q = t.pt(k / 8); mk("circle", { cx: r1(q[0]), cy: r1(q[1]), r: 3.2, fill: ODE }, S.steps); }
    });
    S.odeLbl = label(root, 336, 98, "many small steps", { a: "middle", fs: 17, fill: C.text2 });

    S.map = requirementBox(root, 262, 124, 140, "Flow map", "≈ one pass", C.brand);
    S.inA = diagramArrow(root, "M 466 136 L 410 156", C.brand, 3);
    S.outA = diagramArrow(root, "M 254 150 L 228 114", C.brand, 3);

    S.samples = mk("g", {}, root);
    noiseSample(S.samples, 476, 130);
    S.sampleB = noiseSample(S.samples, 500, 196);

    S.feat = diagramArrow(root, "M 332 208 L 332 346", C.brand, 3);
    S.featLbl = label(root, 348, 304, "features", { fs: 17, fill: C.brand, weight: 700 });
    S.policy = requirementBox(root, 238, 356, 188, "Action policy", "Predicts actions", C.act);
    S.notGen = label(root, 348, 326, "no video generated", { fs: 16, fill: C.text2 });
    return S;
  }

  function resetFlowMapReq(S) {
    setLines(S.phase, "1. The flow ODE maps each noise to one future");
    S.futA.border.setAttribute("stroke", C.border);
    S.futB.border.setAttribute("stroke", C.border);
    [S.odeA, S.odeB, S.inA, S.outA, S.feat].forEach(function (t) { t.draw(0); op(t.e, 1); });
    op([S.futA, S.futB], 0.25); op(S.map, 0.3);
    op([S.steps, S.odeLbl, S.samples, S.featLbl, S.policy, S.notGen], 0); op(S.sampleB, 1);
  }

  function explainFlowMapReq(S, tl) {
    tl.fade(S.samples, 0, 1, 200, 300);
    tl.draw(S.odeA, 500, 1700); tl.draw(S.odeB, 500, 1700);
    tl.fade(S.steps, 0, 1, 700, 1300);
    tl.fade(S.odeLbl, 0, 1, 900, 400);
    tl.fade([S.futA, S.futB], 0.25, 1, 2100, 450);

    // One pass of the flow map replaces the many steps, approximately.
    tl.set(4800, function () { setLines(S.phase, "2. The flow map approximates this in one pass"); });
    tl.fade([S.odeA.e, S.odeA.head, S.odeB.e, S.odeB.head, S.steps, S.odeLbl], 1, 0.35, 4800, 400);
    tl.fade(S.map, 0.3, 1, 4800, 400);
    // follow one sample: one arrow into the flow map, one out to that sample's future
    tl.fade(S.futB, 1, 0.3, 4800, 400);
    tl.fade(S.sampleB, 1, 0.35, 4800, 400);
    tl.draw(S.inA, 5200, 600);
    tl.draw(S.outA, 5900, 600);
    tl.set(6500, function () { S.futA.border.setAttribute("stroke", C.brand); });

    // The policy reads that pass's features; the futures themselves are never rendered.
    tl.set(9300, function () {
      setLines(S.phase, "3. The policy uses the features of that pass");
      S.futA.border.setAttribute("stroke", C.border);
    });
    tl.fade(S.futA, 1, 0.35, 9300, 400);
    tl.fade(S.notGen, 0, 1, 10300, 400);
    tl.fade([S.outA.e, S.outA.head], 1, 0.3, 9300, 400);
    tl.draw(S.feat, 9600, 800);
    tl.fade(S.featLbl, 0, 1, 9900, 400);
    tl.fade(S.policy, 0, 1, 10300, 450);
    tl.set(13500, function () {});
  }

  var FLOW_REQ2 = { key: "req2", layoutFor: function () { return "wide"; }, layouts: { wide: { vb: [560, 386] } }, build: buildAlignReq, reset: resetAlignReq, steps: [explainAlignReq] };
  var FLOW_MAP = { key: "flowmap", layoutFor: function () { return "wide"; }, layouts: { wide: { vb: [560, 446] } }, build: buildFlowMapReq, reset: resetFlowMapReq, steps: [explainFlowMapReq] };

  var FLOW_ALIGN = { key: "flowalign", layoutFor: function () { return "wide"; }, layouts: { wide: { vb: [560, 344] } }, build: buildOwnNoise, reset: resetOwnNoise, steps: [explainOwnNoise] };

  /* ==================================================================== B. pipeline */

  /* Three tabs (FastWAM, IDM, iWAM). Each draws a Training and an Inference panel with the same geometry and
     plays them together, beat for beat: inputs into the video model, its features to the action network,
     actions out. Extra work on one side either keeps the later beats aligned (iWAM: while training maps the
     demonstration to its noise, inference draws random noise) or simply runs longer while the other panel holds
     its finished state (IDM inference: 8 passes to generate a future, then a 9th to read it).
     Panel grid: the left column (current frame, Action network, actions) is the same in every panel and stays
     neutral; the right column holds the future (top) and the noise (bottom) on either side of the video model,
     in the tab's colour, because that is what differs.
     Layout by stage width (pipeLayout): "wide" = two roomy panels side by side; "medium" = two compact panels
     side by side; "narrow" = the compact panels stacked (phones). */

  var PIPE_TXT = {
    train: "Training", infer: "Inference",
    frame: "current frame", instr: "+ instruction",
    vm: "Video model", vmFlow: "Flow map video model", frozen: "frozen", feats: "features", an: "Action network",
    predicted: "predicted", demonstrated: "demonstrated", actions: "actions",
    noFuture: "no future", demo: "demonstration", generated: "generated future", generatedShort: "generated",
    ghost: "future", never: "never generated",
    itsNoise: "its noise", randNoise: "random noise",
    c2n: "future → noise", n2c: "noise → future", c2nLines: "future\n→ noise", n2cLines: "noise\n→ future"
  };

  /* One panel in its own coordinates. lx / rx: centres of the two columns; row1 / row3: tops of the thumbnail rows
     (the video model sits between them); th: thumbnail size (16:9) and its tag; tok: the action rows. */
  var PANEL = {
    wide: {
      w: 432, h: 444, r: 14, fs: 15.5,
      head: { x: 20, y: 32, fs: 17.5 }, badge: { x: 414, y: 27, fs: 15.5 },
      th: { w: 168, h: 94.5, r: 8, off: 4, tfs: 15, tpad: 7, tin: 6 },
      lx: 106, rx: 296, row1: 54, row3: 286,
      vm: { x: 16, y: 192, w: 400, h: 52, fs: 19 }, snowX: 184, an: { h: 64, fs: 17 },
      lane: 6, lblDx: 12, lblLines: false, short: false,
      tok: { y: 396, dy: 26, s: 16, gap: 6 },
      pr: 6, fr: 4.5, lineW: 1.75, laneW: 2.5, arrow: 1
    },
    narrow: {
      w: 300, h: 350, r: 12, fs: 14,
      head: { x: 12, y: 23, fs: 15.5 }, badge: { x: 289, y: 19, fs: 14 },
      th: { w: 124, h: 69.75, r: 7, off: 3, tfs: 14, tpad: 6, tin: 5 },
      lx: 72, rx: 210, row1: 40, row3: 232,
      vm: { x: 8, y: 148, w: 284, h: 40, fs: 16 }, snowX: 136, an: { h: 48, fs: 14.5 },
      lane: 6, lblDx: 11, lblLines: true, short: true,
      tok: { y: 313, dy: 22, s: 13, gap: 4 },
      pr: 5, fr: 4, lineW: 1.5, laneW: 2.25, arrow: 0.85
    }
  };

  var PIPE_LAYOUTS = {
    wide:   { vb: [880, 444], panel: "wide",   train: [0, 0], infer: [448, 0] },
    medium: { vb: [614, 350], panel: "narrow", train: [0, 0], infer: [314, 0] },
    // stacked: the Inference panel has no demonstrated row, so it is shorter (inferH)
    narrow: { vb: [300, 690], panel: "narrow", train: [0, 0], infer: [0, 362], inferH: 328 }
  };
  // Side by side while every label still renders at 12 CSS px or more; stacked below that (phones).
  function pipeLayout(width) { return width >= 760 ? "wide" : width >= 532 ? "medium" : "narrow"; }

  // Tab colours (match the results charts): tone, soft fill, ink (text on white / under white text), line.
  var TONES = {
    fast: ["#EE8866", "#fdf0ea", "#a5432a", "#e27b56"],
    idm:  ["#77AADD", "#eef5fc", "#2f6496", "#5b93cc"],
    iwam: ["#a3214f", "#fbeef3", "#a3214f", "#a3214f"]
  };
  var NEUTRAL = { line: "#c3c8d2", dot: "#4b5266", frozen: "#5d6f88" };

  // The video model's name in both panels: 𝒊WAM's is the learned flow map. A longer name is shifted right of the
  // panel edge as needed and shrunk until it, the gap, and the "frozen" mark fit left of the lanes through the box.
  function vmName(P, flow) {
    var L = P.L, vm = L.vm, t = P.vmLabel, fs = vm.fs, base = vm.y + vm.h / 2;
    setLines(t, flow ? PIPE_TXT.vmFlow : PIPE_TXT.vm);
    t.setAttribute("text-anchor", "middle"); t.setAttribute("x", L.lx); t.setAttribute("font-size", fs);
    t.setAttribute("y", r1(base + fs * 0.36)); P.snow.removeAttribute("transform");
    if (!flow) return;
    var snowW, snowLeft, limit = L.rx - L.lane - 8, gap = L.fs * 0.9, left, w;
    try { var bb = P.snow.getBBox(); snowW = bb.width; snowLeft = bb.x; } catch (e) { snowW = L.fs * 4.2; snowLeft = L.snowX - L.fs * 0.5; }
    for (; fs > vm.fs * 0.7; fs -= 0.5) {
      t.setAttribute("font-size", fs);
      try { w = t.getComputedTextLength(); } catch (e) { w = fs * 10.4; }
      left = Math.max(vm.x + 10, L.lx - w / 2);
      if (left + w + gap + snowW <= limit) break;
    }
    t.setAttribute("text-anchor", "start"); t.setAttribute("x", r1(left));
    t.setAttribute("y", r1(base + fs * 0.36));
    P.snow.setAttribute("transform", "translate(" + r1(left + w + gap - snowLeft) + " 0)");
  }

  function tone(S, k) {
    [S.train, S.infer].forEach(function (P) { if (P && P.vmLabel) vmName(P, k === "iwam"); });
    var t = TONES[k], st = S.w.scene.style;
    st.setProperty("--p-tone", t[0]); st.setProperty("--p-soft", t[1]);
    st.setProperty("--p-ink", t[2]); st.setProperty("--p-line", t[3]);
  }

  function snowflake(parent, x, y, s, color) {
    var g = mk("g", { transform: "translate(" + x + " " + y + ") scale(" + s + ")" }, parent);
    var d = "";
    for (var a = 0; a < 3; a++) {
      var ang = a * Math.PI / 3, cx = Math.cos(ang), cy = Math.sin(ang);
      d += "M " + r1(-11 * cx) + " " + r1(-11 * cy) + " L " + r1(11 * cx) + " " + r1(11 * cy) + " ";
    }
    for (var b = 0; b < 6; b++) {
      var an = b * Math.PI / 3, px = 7 * Math.cos(an), py = 7 * Math.sin(an), l1 = an + 0.7, l2 = an - 0.7;
      d += "M " + r1(px + 4 * Math.cos(l1)) + " " + r1(py + 4 * Math.sin(l1)) + " L " + r1(px) + " " + r1(py) +
           " L " + r1(px + 4 * Math.cos(l2)) + " " + r1(py + 4 * Math.sin(l2)) + " ";
    }
    mk("path", { d: d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
    return g;
  }

  // One arrowhead shape everywhere (tip at 0,0, pointing along +x).
  function headPath(s) { return "M " + r1(-9 * s) + " " + r1(-5 * s) + " L " + r1(s) + " 0 L " + r1(-9 * s) + " " + r1(5 * s) + " Z"; }

  // An open chevron (tip at 0,0, pointing along +x): the line itself runs to the tip.
  function openHead(s) { return "M " + r1(-7 * s) + " " + r1(-4.5 * s) + " L 0 0 L " + r1(-7 * s) + " " + r1(4.5 * s); }

  // A fixed, neutral straight arrow.
  function pArrow(parent, x1, y1, x2, y2, L) {
    var g = mk("g", {}, parent), ang = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    mk("path", { d: "M " + x1 + " " + y1 + " L " + x2 + " " + y2, fill: "none", stroke: NEUTRAL.line, "stroke-width": L.lineW, "stroke-linecap": "round" }, g);
    mk("path", { d: openHead(L.arrow), fill: "none", stroke: NEUTRAL.line, "stroke-width": L.lineW, "stroke-linecap": "round", "stroke-linejoin": "round",
      transform: "translate(" + r1(x2) + " " + r1(y2) + ") rotate(" + r1(ang) + ")" }, g);
    return g;
  }

  // A lane in the tab's colour, drawn while its dot travels; its head fades in as it completes.
  function pLane(parent, d, L) {
    var t = new Track(parent, d, { "stroke-width": L.laneW });
    t.e.style.stroke = "var(--p-line)";
    var q = t.pt(1), hg = mk("g", {}, parent), hp = mk("path", { d: openHead(L.arrow * 1.1), fill: "none", "stroke-width": L.laneW, "stroke-linecap": "round", "stroke-linejoin": "round" }, hg);
    hp.style.stroke = "var(--p-line)";
    var n = new N(hg, q[0], q[1]); n.r = t.angle(0.995); n.apply();
    t.head = n; op(n, 0);
    return t;
  }

  // Moving dot with a soft halo; paint() recolours it (a CSS colour or var()).
  function pDot(parent, r, toned) {
    var g = mk("g", { "class": "a-particle" }, parent);
    var halo = mk("circle", { r: r * 2.1, opacity: 0.18 }, g);
    var core = mk("circle", { r: r, stroke: "#fff", "stroke-width": Math.max(1.4, r * 0.3) }, g);
    var n = new N(g, 0, 0);
    n.paint = function (c) { halo.style.fill = c; core.style.fill = c; };
    n.paint(toned ? "var(--p-line)" : NEUTRAL.dot);
    op(n, 0);
    return n;
  }

  /* A thumbnail at (cx, cy): optional plain cards behind it (a clip, not a single frame), the front frame with named
     image layers (only one or two shown at a time), a tag in its corner; and, in the same spot, a dashed
     placeholder (an empty slot, "no future", the future that is never generated). */
  function pThumb(w, parent, L, cx, cy, layers, stack) {
    var th = L.th, x = cx - th.w / 2, y = cy - th.h / 2, n = { layers: {} };
    n.g = mk("g", { "class": "a-thumb" }, parent);
    if (stack) for (var i = 2; i >= 1; i--) {
      mk("rect", { x: x + i * th.off, y: y - i * th.off, width: th.w, height: th.h, rx: th.r, "class": "a-card" }, n.g);
    }
    var id = w.uid("th"), cp = mk("clipPath", { id: id }, w.defs);
    mk("rect", { x: x, y: y, width: th.w, height: th.h, rx: th.r }, cp);
    var fg = mk("g", { "clip-path": "url(#" + id + ")" }, n.g);
    mk("rect", { x: x, y: y, width: th.w, height: th.h, fill: "#dfe2e8" }, fg);
    Object.keys(layers).forEach(function (k) {
      n.layers[k] = mk("image", { href: w.url(layers[k]), x: x, y: y, width: th.w, height: th.h, preserveAspectRatio: "xMidYMid slice" }, fg);
    });
    mk("rect", { x: x + 0.5, y: y + 0.5, width: th.w - 1, height: th.h - 1, rx: th.r, "class": "a-clip-edge" }, n.g);
    var tagH = Math.round(th.tfs * 1.6);
    n.tag = chip(w, n.g, x + th.tin, y + th.h - th.tin - tagH / 2, "", { fs: th.tfs, h: tagH, padX: th.tpad, anchor: "start", color: "#fff", weight: 600 });
    n.tag.rect.setAttribute("rx", 5); n.tag.e.setAttribute("class", "a-chip a-tag");
    n.tagTone = function (on) { n.tag.rect.style.fill = on ? "var(--p-ink)" : "rgba(20, 22, 34, 0.7)"; };
    n.tagTone(false);

    n.ph = mk("g", {}, parent);
    mk("rect", { x: x + 0.75, y: y + 0.75, width: th.w - 1.5, height: th.h - 1.5, rx: th.r, "class": "a-ph" }, n.ph);
    n.phT1 = label(n.ph, cx, cy, "", { cls: "a-tm", a: "middle", fs: L.fs, weight: 600 });
    n.phT2 = label(n.ph, cx, cy, "", { a: "middle", fs: L.fs, weight: 700, fill: "var(--p-ink)" });
    n.place = function (t1, t2) {          // show the placeholder, with up to two lines of text
      var fs = L.fs, base = fs * 0.36;
      setLines(n.phT1, t1 || ""); setLines(n.phT2, t2 || "");
      n.phT1.setAttribute("y", r1(t2 ? cy - 0.62 * fs + base : cy + base));
      n.phT2.setAttribute("y", r1(cy + 0.62 * fs + base));
      op(n.g, 0); op(n.ph, 1);
    };
    n.show = function (text, toned) { n.tag.text(text); n.tagTone(toned); op(n.g, 1); op(n.ph, 0); };
    n.hide = function () { op(n.g, 0); op(n.ph, 0); };
    return n;
  }

  function laneLabel(parent, x, midY, s, L) {
    var lines = s.split("\n").length, fs = L.fs;
    return label(parent, x, r1(midY + fs * 0.36 - (lines - 1) * 0.61 * fs), s, { cls: "a-halo", fs: fs, weight: 650, fill: "var(--p-ink)" });
  }

  // One Training or Inference panel at (ox, oy). Returns its parts.
  function buildPanel(w, parent, L, kind, ox, oy, h) {
    var T = PIPE_TXT, P = { kind: kind, L: L };
    var g = mk("g", { "class": "a-panel", transform: "translate(" + ox + " " + oy + ")" }, parent);
    mk("rect", { x: 0.5, y: 0.5, width: L.w - 1, height: (h || L.h) - 1, rx: L.r, "class": "a-panel-bg" }, g);
    var lLinks = mk("g", {}, g), lBoxes = mk("g", {}, g), lCards = mk("g", {}, g), lLanes = mk("g", {}, g),
        lParts = mk("g", {}, g), lTop = mk("g", {}, g);

    var th = L.th, fs = L.fs, base = r1(fs * 0.36), LX = L.lx, RX = L.rx;
    var y1 = L.row1 + th.h / 2, y3 = L.row3 + th.h / 2, row1Bot = L.row1 + th.h;
    var vm = L.vm, vmTop = vm.y, vmBot = vm.y + vm.h, vmMid = vm.y + vm.h / 2;
    var stackTop = L.row3 - 2 * th.off, aeTop = L.row3, aeBot = L.row3 + L.an.h;
    var dn = RX - L.lane, up = RX + L.lane;
    var tk = L.tok, tokTop = tk.y - tk.s / 2;
    var gapTop = (row1Bot + vmTop) / 2, gapBot = (vmBot + stackTop) / 2, gapFeat = (vmBot + aeTop) / 2;

    P.head = label(lTop, L.head.x, L.head.y, kind === "train" ? T.train : T.infer, { fs: L.head.fs, weight: 700 });

    // fixed, neutral: current frame -> video model -> features -> action network -> actions
    pArrow(lLinks, LX, row1Bot + 3, LX, vmTop - 3, L);
    pArrow(lLinks, LX, vmBot + 3, LX, aeTop - 3, L);
    pArrow(lLinks, LX, aeBot + 3, LX, tokTop - 5, L);
    label(lTop, LX + 11, r1(gapTop + base), T.instr, { cls: "a-t2", fs: fs });
    P.lblFeat = label(lTop, LX + 11, r1(gapFeat + base), T.feats, { cls: "a-tm", fs: fs });

    // video model across the panel; action network in the left column (thumbnail width, top-aligned with the noise)
    mk("rect", { x: vm.x, y: vmTop, width: vm.w, height: vm.h, rx: 12, "class": "a-vm" }, lBoxes);
    P.vmFlash = mk("rect", { x: vm.x, y: vmTop, width: vm.w, height: vm.h, rx: 12 }, lBoxes);
    P.vmFlash.style.fill = "var(--p-tone)";
    P.vmLabel = label(lBoxes, LX, r1(vmMid + vm.fs * 0.36), T.vm, { a: "middle", fs: vm.fs, weight: 700, cls: "a-vm-t" });
    P.snow = mk("g", {}, lBoxes);
    snowflake(P.snow, L.snowX, vmMid, fs / 21, NEUTRAL.frozen);
    label(P.snow, r1(L.snowX + fs * 0.78), r1(vmMid + base), T.frozen, { fs: fs, fill: NEUTRAL.frozen, weight: 600 });
    var ax = LX - th.w / 2;
    mk("rect", { x: ax, y: aeTop, width: th.w, height: L.an.h, rx: 12, "class": "a-an" }, lBoxes);
    P.aeFlash = mk("rect", { x: ax, y: aeTop, width: th.w, height: L.an.h, rx: 12 }, lBoxes);
    P.aeFlash.style.fill = "var(--p-tone)";
    label(lBoxes, LX, r1(aeTop + L.an.h / 2 + L.an.fs * 0.36), T.an, { a: "middle", fs: L.an.fs, weight: 700, cls: "a-an-t" });

    // thumbnails: the current frame (every panel); the future slot and the noise slot (what differs)
    P.frame = pThumb(w, lCards, L, LX, y1, { img: "obs" }, false);
    P.frame.show(T.frame, false);
    P.fut = pThumb(w, lCards, L, RX, y1, { demo: "fut3", gen: "alt1", noise: "noise_prior" }, true);
    P.noise = pThumb(w, lCards, L, RX, y3, { rand: "noise_prior", its: "noise_fut3" }, true);

    // lanes: read the future (down into the video model), future -> noise (down, through it),
    // noise -> video model (up), noise -> future (up, through it: IDM's generation)
    P.lnRead = pLane(lLanes, "M " + dn + " " + (row1Bot + 3) + " L " + dn + " " + (vmTop - 3), L);
    P.lnC2N = pLane(lLanes, "M " + dn + " " + (row1Bot + 3) + " L " + dn + " " + (stackTop - 4), L);
    P.lnN2V = pLane(lLanes, "M " + up + " " + (stackTop - 3) + " L " + up + " " + (vmBot + 3), L);
    P.lnGen = pLane(lLanes, "M " + up + " " + (stackTop - 3) + " L " + up + " " + (row1Bot + 4), L);
    // noise -> video model -> features -> action network as one lane (iWAM): the noise enters the video model, runs
    // along its lower edge and leaves as the features the action network reads. It shows which run the features
    // come from (the noise -> future one), as in the paper's training figure.
    var fy = vmBot - (vm.h >= 50 ? 8 : 6), rr = 8;
    var thru = "M " + up + " " + (stackTop - 3) + " L " + up + " " + (fy + rr) + " Q " + up + " " + fy + " " + (up - rr) + " " + fy +
               " L " + (LX + rr) + " " + fy + " Q " + LX + " " + fy + " " + LX + " " + (fy + rr) + " L " + LX + " " + (aeTop - 7);
    P.lnThru = pLane(lLanes, thru, L);
    P.tr = {
      thru: new Track(null, thru),
      frame: new Track(null, "M " + LX + " " + row1Bot + " L " + LX + " " + (vmTop + 12)),
      read: new Track(null, "M " + dn + " " + row1Bot + " L " + dn + " " + (vmTop + 12)),
      c2n: new Track(null, "M " + dn + " " + row1Bot + " L " + dn + " " + (stackTop - 2)),
      n2v: new Track(null, "M " + up + " " + stackTop + " L " + up + " " + (vmBot - 12)),
      gen: new Track(null, "M " + up + " " + stackTop + " L " + up + " " + row1Bot),
      feat: new Track(null, "M " + LX + " " + (vmBot - 8) + " L " + LX + " " + (aeTop + 10))
    };
    var lx = up + L.lblDx;
    P.lblC2N = laneLabel(lTop, lx, gapTop, L.lblLines ? T.c2nLines : T.c2n, L);
    P.lblN2C = laneLabel(lTop, lx, gapBot, L.lblLines ? T.n2cLines : T.n2c, L);

    // moving dots
    P.dFrame = pDot(lParts, L.pr, false);
    P.dFut = pDot(lParts, L.pr, true);
    P.dNoise = pDot(lParts, L.pr, true);
    P.dFeat = [0, 1, 2].map(function () { return pDot(lParts, L.fr, false); });

    // actions: empty slots until the network acts; training adds the demonstrated row below, to compare
    var span = 5 * tk.s + 4 * tk.gap, x0 = LX - span / 2, tx = r1(x0 + span + 10);
    function row(y, cls) {
      var cells = [];
      for (var i = 0; i < 5; i++) {
        var cg = mk("g", {}, lCards), n = new N(cg, x0 + tk.s / 2 + i * (tk.s + tk.gap), y);
        mk("rect", { x: -tk.s / 2, y: -tk.s / 2, width: tk.s, height: tk.s, rx: 3.5, "class": cls }, cg);
        op(n, 0);
        cells.push(n);
      }
      return cells;
    }
    for (var si = 0; si < 5; si++) {
      mk("rect", { x: r1(x0 + si * (tk.s + tk.gap) + 0.75), y: r1(tokTop + 0.75), width: tk.s - 1.5, height: tk.s - 1.5, rx: 3.5, "class": "a-slot" }, lCards);
    }
    P.rowAct = row(tk.y, "a-tok");
    P.rowDemo = [];
    if (kind === "train") {
      label(lCards, tx, r1(tk.y + base), T.predicted, { cls: "a-t2", fs: fs });
      P.rowDemo = row(tk.y + tk.dy, "a-tok-demo");
      P.cmp = mk("g", {}, lCards);
      for (var ci = 0; ci < 5; ci++) {
        var cx = r1(x0 + tk.s / 2 + ci * (tk.s + tk.gap));
        mk("path", { d: "M " + cx + " " + r1(tk.y + tk.s / 2 + 2.5) + " L " + cx + " " + r1(tk.y + tk.dy - tk.s / 2 - 2.5), "class": "a-cmp" }, P.cmp);
      }
      P.lblDemo = label(lCards, tx, r1(tk.y + tk.dy + base), T.demonstrated, { cls: "a-t2", fs: fs });
    } else {
      label(lCards, tx, r1(tk.y + base), T.actions, { cls: "a-t2", fs: fs });
      // pass counter: Inference panels only
      P.badge = chip(w, lTop, L.badge.x, L.badge.y, "1 pass", { fs: L.badge.fs, anchor: "end", weight: 700, stroke: "#fff" });
      P.badge.rect.style.fill = "var(--p-soft)"; P.badge.rect.style.stroke = "var(--p-tone)";
      P.badge.t.style.fill = "var(--p-ink)"; P.badge.e.setAttribute("class", "a-chip a-badge");
    }
    return P;
  }

  function buildPipe(w, G) {
    var L = PANEL[G.panel];
    return {
      G: G, w: w,
      train: buildPanel(w, w.scene, L, "train", G.train[0], G.train[1]),
      infer: buildPanel(w, w.scene, L, "infer", G.infer[0], G.infer[1], G.inferH)
    };
  }

  function resetPanel(P) {
    op([P.vmFlash, P.aeFlash, P.snow, P.lblC2N, P.lblN2C], 0);
    P.fut.hide(); P.noise.hide();
    op(P.fut.tag, 1); op(P.noise.tag, 1);
    [P.lnRead, P.lnC2N, P.lnN2V, P.lnGen, P.lnThru].forEach(function (t) { t.draw(0); });
    op(P.lnC2N.e, 1); P.lblFeat.style.fill = "";
    op([P.dFrame, P.dFut, P.dNoise], 0); op(P.dFeat, 0);
    P.rowAct.concat(P.rowDemo).forEach(function (n) { op(n, 0); n.scale(1); });
    if (P.cmp) op([P.cmp, P.lblDemo], 0);
    if (P.badge) { op(P.badge, 0); P.badge.scale(1); }
  }
  function resetPipe(S) { resetPanel(S.train); resetPanel(S.infer); }

  // States used at the start of a tab
  function featTone(P, on) { P.dFeat.forEach(function (d) { d.paint(on ? "var(--p-line)" : NEUTRAL.dot); }); }
  function showFuture(P, which) {
    var T = PIPE_TXT, f = P.fut;
    op(f.layers.demo, which === "demo" ? 1 : 0); op(f.layers.gen, which === "gen" ? 1 : 0); op(f.layers.noise, 0);
    f.show(which === "demo" ? T.demo : P.L.short ? T.generatedShort : T.generated, true);
  }
  function setNoise(P, which) {              // the noise slot's content; shown later (or straight away by the caller)
    var n = P.noise;
    op(n.layers.its, which === "its" ? 1 : 0); op(n.layers.rand, which === "its" ? 0 : 1);
    n.tag.text(which === "its" ? PIPE_TXT.itsNoise : PIPE_TXT.randNoise); n.tagTone(true);
  }

  /* Beats. Every tab plays both panels on one clock; MOVE is how long the inputs take to reach the video model. */
  var MOVE = 750;
  function run(tl, dot, tr, at, dur, ease) {
    tl.set(at, function () { var q = tr.pt(0); dot.to(q[0], q[1]); });
    tl.fade(dot, 0, 1, at, 140);
    tl.travel(dot, tr, at, dur, 0, 1, ease);
    tl.fade(dot, 1, 0, at + dur - 130, 150);
  }
  function flash(tl, P, at, peak) { tl.pulse(P.vmFlash, at, 520, peak || 0.16); }
  function passBadge(tl, P, at, s) {
    tl.set(at, function () { P.badge.text(s); op(P.badge, 1); });
    tl.bump(P.badge, at, 280, 0.12);
  }
  function featFlow(tl, P, at) {
    P.dFeat.forEach(function (d, i) { run(tl, d, P.tr.feat, at + i * 90, 480, E.sine); });
    return at + 2 * 90 + 480;
  }
  function actFlow(tl, P, at) {
    tl.pulse(P.aeFlash, at, 520, 0.12);
    P.rowAct.forEach(function (n, i) { tl.pop(n, at + 150 + i * 80, 380); });
    return at + 150 + 4 * 80 + 380;
  }
  // Training: the demonstrated actions appear under the predicted ones, and the two rows are compared.
  function compareFlow(tl, P, at) {
    P.rowDemo.forEach(function (n, i) { tl.pop(n, at + i * 70, 360); });
    tl.fade(P.lblDemo, 0, 1, at, 400);
    tl.fade(P.cmp, 0, 1, at + 280, 420);
    return at + 4 * 70 + 420;
  }
  // The pass whose features the action network reads: the current frame (+ the future, or the noise) goes in,
  // the video model runs once, its features flow to the action network, actions come out.
  function featurePass(tl, P, at, o) {
    o = o || {};
    run(tl, P.dFrame, P.tr.frame, at, MOVE);
    if (o.read) { run(tl, P.dFut, P.tr.read, at, MOVE); tl.draw(P.lnRead, at, MOVE); }
    var t = at + MOVE - 80;
    if (o.noise) {
      // one continuous run: the noise goes into the video model and comes out as the features
      var thruDur = MOVE + 900;
      run(tl, P.dNoise, P.tr.thru, at, thruDur, E.sine);
      tl.draw(P.lnThru, at, thruDur, 0, 1, E.sine);
      tl.fade(P.lblN2C, 0, 1, at + 150, 450);
      flash(tl, P, at + 350, 0.14);
      if (o.badge) passBadge(tl, P, at + 350, o.badge);
      t = actFlow(tl, P, at + thruDur - 120);
      if (P.kind === "train") t = compareFlow(tl, P, t + 40);
      return t;
    }
    flash(tl, P, t);
    if (o.badge) passBadge(tl, P, t, o.badge);
    t = featFlow(tl, P, t + 140);
    t = actFlow(tl, P, t - 60);
    if (P.kind === "train") t = compareFlow(tl, P, t + 40);
    return t;
  }

  // 1 · FastWAM: no future in training or at inference; both panels run the same single pass.
  function pipeFast(S, tl) {
    var A = S.train, B = S.infer;
    tl.set(0, function () {
      tone(S, "fast");
      [A, B].forEach(function (P) { P.fut.place(PIPE_TXT.noFuture); featTone(P, false); });
    });
    featurePass(tl, A, 300);
    featurePass(tl, B, 300, { badge: "1 pass" });
  }

  // 2 · IDM: training reads the demonstrated future; inference must first generate a future (8 passes, counted on
  //     its badge) and then read it (9th) while the finished Training panel waits.
  function pipeIdm(S, tl) {
    var A = S.train, B = S.infer, T = PIPE_TXT;
    tl.set(0, function () {
      tone(S, "idm");
      showFuture(A, "demo"); featTone(A, true);
      setNoise(B, "rand"); op(B.noise.g, 1);
      B.fut.place(""); op(B.fut.layers.demo, 0); op(B.fut.layers.gen, 1); op(B.fut.layers.noise, 1);
      B.fut.tag.text(B.L.short ? T.generatedShort : T.generated); B.fut.tagTone(true); op(B.fut.tag, 0);
      featTone(B, true);
    });
    featurePass(tl, A, 300, { read: true });

    var t0 = 300, per = 430, dur = 380;
    tl.draw(B.lnGen, t0, dur);
    tl.fade(B.lblN2C, 0, 1, t0 + 120, 450);
    for (var k = 1; k <= 8; k++) {
      (function (k) {
        var at = t0 + (k - 1) * per;
        run(tl, B.dNoise, B.tr.gen, at, dur, E.sine);
        tl.pulse(B.vmFlash, at + 30, 380, 0.12);          // peaks while the dot crosses the video model
        passBadge(tl, B, at + 150, k === 1 ? "1 pass" : k + " passes");
        if (k === 1) { tl.fade(B.fut.ph, 1, 0, at + dur - 80, 220); tl.fade(B.fut.g, 0, 1, at + dur - 80, 220); }
        tl.fade(B.fut.layers.noise, 1 - (k - 1) / 8, 1 - k / 8, at + dur - 60, 220);
      })(k);
    }
    var gen = t0 + 7 * per + dur;
    tl.fade(B.fut.tag, 0, 1, gen, 350);
    featurePass(tl, B, gen + 260, { read: true, badge: "9 passes" });
  }

  // 3 · iWAM: while training maps the demonstration to its own noise (one transformation, no pass count; the video
  //     model is frozen), inference draws random noise. Then both panels run the same single noise -> future pass.
  function pipeIwam(S, tl) {
    var A = S.train, B = S.infer, T = PIPE_TXT;
    tl.set(0, function () {
      tone(S, "iwam");
      showFuture(A, "demo"); op(A.snow, 1); featTone(A, true);
      setNoise(A, "its"); A.noise.place("");
      B.fut.place(T.ghost, T.never); featTone(B, true);
      setNoise(B, "rand"); B.noise.place("");
    });
    run(tl, A.dFut, A.tr.c2n, 300, 1000);
    tl.draw(A.lnC2N, 300, 1000);
    tl.fade(A.lblC2N, 0, 1, 400, 450);
    flash(tl, A, 620, 0.12);
    [A, B].forEach(function (P) {
      tl.fade(P.noise.ph, 1, 0, 1150, 300);
      tl.fade(P.noise.g, 0, 1, 1150, 380);
      tl.set(0, function () { P.lblFeat.style.fill = "var(--p-ink)"; });
    });
    // finding the noise is only preparation: once the noise is there, that lane steps back
    tl.fade([A.lnC2N.e, A.lnC2N.head, A.lblC2N], 1, 0.3, 1450, 400);
    featurePass(tl, A, 1600, { noise: true });
    featurePass(tl, B, 1600, { noise: true, badge: "1 pass" });
  }

  // ?pipeline= / iwamAnim.pipeline.go(): a name or a 1-based number. The old iWAM training / inference names map to iWAM.
  function pipeIndex(x) {
    if (x === null || x === undefined || x === "") return -1;
    var s = String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
    var named = { iwam: 0, train: 0, training: 0, iwamtraining: 0, infer: 0, inference: 0, iwaminference: 0, test: 0, fastwam: 1, fast: 1, idm: 2 };
    if (Object.prototype.hasOwnProperty.call(named, s)) return named[s];
    var n = parseInt(s, 10);
    return n >= 1 && n <= 3 ? n - 1 : -1;
  }

  var PIPE = {
    key: "pipeline",
    layouts: PIPE_LAYOUTS,
    layoutFor: pipeLayout,
    build: buildPipe,
    reset: resetPipe,
    steps: [pipeIwam, pipeFast, pipeIdm].map(function (step) {
      return function (S, tl) { step(S, slowed(tl, 0, 1.25)); };
    }),
    startStep: function () { var i = pipeIndex(QUERY.get("pipeline")); return i >= 0 ? i : 0; }
  };

  /* Overview: 𝒊WAM's inference panel on its own, beside the success-vs-latency plot. The viewBox scales it. */
  function heroIwam(S, tl) {
    var B = S.infer, T = PIPE_TXT;
    tl.set(0, function () {
      tone(S, "iwam");
      B.fut.place(T.ghost, T.never); featTone(B, true);
      setNoise(B, "rand"); B.noise.place("");
      B.lblFeat.style.fill = "var(--p-ink)";
    });
    tl.fade(B.noise.ph, 1, 0, 250, 300);
    tl.fade(B.noise.g, 0, 1, 250, 380);
    featurePass(tl, B, 700, { noise: true, badge: "1 pass" });
  }
  var PIPE_HERO = {
    key: "hero",
    layouts: { one: { vb: [432, 444] } },
    layoutFor: function () { return "one"; },
    build: function (w) {
      var P = buildPanel(w, w.scene, PANEL.wide, "infer", 0, 0);
      setLines(P.head, "𝒊WAM at inference");
      return { w: w, infer: P };
    },
    reset: function (S) { resetPanel(S.infer); },
    steps: [function (S, tl) { heroIwam(S, slowed(tl, 0, 1.25)); }]
  };

  /* ------------------------------------------------------------------ boot */

  function boot() {
    var api = window.iwamAnim = window.iwamAnim || {};
    var flowEl = document.getElementById("anim-flow");
    if (flowEl && flowEl.querySelector("svg.anim-svg")) {
      api.flow = new Widget(flowEl, FLOW).api(function (x) { return parseInt(x, 10) - 1; });
    }
    [["anim-spec", FLOW_SPEC, "spec"], ["anim-req2", FLOW_REQ2, "req2"], ["anim-flowmap", FLOW_MAP, "flowmap"],
     ["anim-align", FLOW_ALIGN, "align"]].forEach(function (d) {
      d[1].startStep = flowStart(d[1]);
      var el = document.getElementById(d[0]);
      if (el && el.querySelector("svg.anim-svg")) api[d[2]] = new Widget(el, d[1]).api(function (x) { return parseInt(x, 10) - 1; });
    });
    // Test hook: ?seek=MS freezes the two requirement animations at that time.
    var sk = parseInt(QUERY.get("seek"), 10);
    if (sk >= 0) ["spec", "req2", "flowmap", "align"].forEach(function (k) { if (api[k]) api[k].seek(sk); });
    var heroEl = document.getElementById("anim-hero");
    if (heroEl && heroEl.querySelector("svg.anim-svg")) api.hero = new Widget(heroEl, PIPE_HERO).api(function () { return 0; });
    var pipeEl = document.getElementById("anim-pipeline");
    if (pipeEl && pipeEl.querySelector("svg.anim-svg")) {
      api.pipeline = new Widget(pipeEl, PIPE).api(pipeIndex);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
