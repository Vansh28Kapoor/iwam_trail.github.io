/* iWAM project page — interactive result charts (Chart.js), styled like bigpicturepolicies.github.io.
   Every number comes from the section's front matter (rendered as JSON next to each <canvas>).
   If Chart.js cannot load, the same numbers are shown as plain tables. */
(function () {
  "use strict";

  var INK = "#1a1a2e", TEXT2 = "#4a4a6a", MUTED = "#6b6b84", GRID = "rgba(0,0,0,0.08)", ACCENT = "#a3214f";
  var FONT = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  var TINY = 300;   // chart width (px) below which bar charts drop their y-axis title
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function fmt(v) { return (Math.round(v * 10) / 10).toFixed(v % 1 === 0 ? 0 : 1); }

  /* ---- plugins --------------------------------------------------------- */

  // Thin dark outline around every bar + value labels on top (BPP look). On narrow charts a label can be
  // wider than its bar; it is nudged sideways off a taller neighbouring bar and away from the next label.
  var barDecor = {
    id: "barDecor",
    afterDatasetsDraw: function (chart) {
      if (chart.config.type !== "bar") return;
      var ctx = chart.ctx, small = chart.width < 560, groups = [], bars = [];
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      chart.data.datasets.forEach(function (ds, i) {
        var meta = chart.getDatasetMeta(i);
        if (meta.hidden) return;
        meta.data.forEach(function (bar, j) {
          var p = bar.getProps(["x", "y", "base", "width"]);  // current (animated) geometry
          var top = Math.min(p.y, p.base), h = Math.abs(p.base - p.y);
          ctx.strokeStyle = "rgba(26,26,46,0.85)";
          ctx.lineWidth = 1.1;
          if (h > 0.5) ctx.strokeRect(p.x - p.width / 2 + 0.5, top + 0.5, p.width - 1, h - 1);
          else { ctx.beginPath(); ctx.moveTo(p.x - p.width / 2, p.base - 0.5); ctx.lineTo(p.x + p.width / 2, p.base - 0.5); ctx.stroke(); }
          (bars[j] = bars[j] || []).push({ ds: i, l: p.x - p.width / 2, r: p.x + p.width / 2, top: top });
          var v = ds.data[j];
          if (p.width < 11 || v === null || v === undefined) return;
          var label = { ds: i, text: fmt(v) + (small ? "" : "%"), x: p.x, y: top - 3, color: ds.isOurs ? ACCENT : TEXT2,
                        font: (ds.isOurs ? "700 " : "500 ") + (small ? "9.5px " : "11px ") + FONT };
          ctx.font = label.font;
          var m = ctx.measureText(label.text);
          label.w = m.width;
          label.top = label.y - (m.actualBoundingBoxAscent || 8);
          label.bottom = label.y + (m.actualBoundingBoxDescent || 0);
          (groups[j] = groups[j] || []).push(label);
        });
      });
      groups.forEach(function (labels, j) {
        labels.sort(function (a, b) { return a.x - b.x; });
        for (var pass = 0; pass < 3; pass++) {
          for (var k = 1; k < labels.length; k++) {                     // labels at the same height: keep a 3px gap
            var a = labels[k - 1], b = labels[k];
            if (a.bottom + 1 < b.top || b.bottom + 1 < a.top) continue;
            var gap = (b.x - b.w / 2) - (a.x + a.w / 2);
            if (gap < 3) { a.x -= (3 - gap) / 2; b.x += (3 - gap) / 2; }
          }
          labels.forEach(function (l) {                                  // stay off taller bars beside the label
            (bars[j] || []).forEach(function (bar) {
              if (bar.ds === l.ds || bar.top >= l.bottom) return;
              if (bar.l >= l.x) l.x -= Math.max(0, l.x + l.w / 2 + 1 - bar.l);
              else l.x += Math.max(0, bar.r - (l.x - l.w / 2 - 1));
            });
          });
        }
        labels.forEach(function (l) { ctx.font = l.font; ctx.fillStyle = l.color; ctx.fillText(l.text, l.x, l.y); });
      });
      ctx.restore();
    }
  };

  // Dashed separator before the last group when it is an average (BPP look).
  var avgSeparator = {
    id: "avgSeparator",
    afterDraw: function (chart) {
      if (chart.config.type !== "bar") return;
      var labels = chart.data.labels || [];
      if (labels.length < 2 || !/^(avg|average)/i.test(String(labels[labels.length - 1]))) return;
      var x = chart.scales.x, a = chart.chartArea;
      var sx = (x.getPixelForValue(labels.length - 2) + x.getPixelForValue(labels.length - 1)) / 2;
      var ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,0.3)"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(sx, a.top); ctx.lineTo(sx, a.bottom); ctx.stroke();
      ctx.restore();
    }
  };

  // Bar charts with `spans`: a coloured heading above a run of bars; a span with `mean` also gets a shaded
  // band up to that level with a dashed line and label, and `arrow_from` draws an arrow from that bar up to it.
  var spanDecor = {
    id: "spanDecor",
    beforeDatasetsDraw: function (chart) {
      var spans = (chart.options.plugins.spanDecor || {}).spans || [];
      if (chart.config.type !== "bar" || !spans.length) return;
      var ctx = chart.ctx, a = chart.chartArea, xs = chart.scales.x, ys = chart.scales.y;
      var step = xs.getPixelForValue(1) - xs.getPixelForValue(0), small = chart.width < 420;
      // Follow the bars as they grow, so the mean level, its arrow and its label rise with them.
      var data0 = chart.data.datasets[0].data, bars0 = chart.getDatasetMeta(0).data, top = 0, grow = 1;
      data0.forEach(function (v, i) { if (v > data0[top]) top = i; });
      if (bars0[top]) {
        var g = bars0[top].getProps(["y", "base"]), full = g.base - ys.getPixelForValue(data0[top]);
        grow = full > 0 ? Math.max(0, Math.min(1, (g.base - g.y) / full)) : 1;
      }
      var zero = ys.getPixelForValue(0);
      ctx.save();
      spans.forEach(function (sp) {
        var l = xs.getPixelForValue(sp.from) - step / 2 + 8, r = xs.getPixelForValue(sp.to) + step / 2 - 2;
        ctx.strokeStyle = sp.color; ctx.fillStyle = sp.color; ctx.lineWidth = 1.5; ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(l, a.top - 12); ctx.lineTo(r, a.top - 12); ctx.stroke();
        ctx.font = "700 " + (small ? "10.5px " : "12.5px ") + FONT;
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.fillText(sp.text, (l + r) / 2, a.top - 18);
        if (sp.mean === undefined) return;
        var my = zero + (ys.getPixelForValue(sp.mean) - zero) * grow, bl = l - 8;
        ctx.globalAlpha = 0.16; ctx.fillRect(bl, my, a.right - bl, a.bottom - my); ctx.globalAlpha = 1;
        ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(bl, my); ctx.lineTo(a.right, my); ctx.stroke();
        if (sp.arrow_from !== undefined) {
          var bar = chart.getDatasetMeta(0).data[sp.arrow_from];
          var fy = zero + (ys.getPixelForValue(data0[sp.arrow_from]) - zero) * grow;
          var bx = bar ? bar.x + bar.width / 2 : xs.getPixelForValue(sp.arrow_from), ax = bl - 12;
          ctx.strokeStyle = chart.data.datasets[0].backgroundColor[sp.arrow_from] || sp.color;
          ctx.beginPath(); ctx.moveTo(bx + 3, fy); ctx.lineTo(ax, fy); ctx.stroke();
          ctx.strokeStyle = sp.color;
          ctx.beginPath(); ctx.moveTo(ax, my); ctx.lineTo(bl, my); ctx.stroke();
          ctx.setLineDash([]); ctx.lineWidth = 1.6;
          if (fy - my > 10) arrow(ctx, ax, fy, ax, my + 1);
        }
        if (sp.mean_text) {                       // above the dashed line, over the two shortest neighbouring bars
          var data = chart.data.datasets[0].data, at = sp.from, best = Infinity;
          for (var i = sp.from; i < sp.to; i++) { var m = Math.max(data[i], data[i + 1]); if (m < best) { best = m; at = i; } }
          ctx.font = "700 " + (small ? "10.5px " : "12.5px ") + FONT;
          ctx.globalAlpha = grow;
          ctx.fillText(sp.mean_text, xs.getPixelForValue(at) + step / 2, my - 5);
          ctx.globalAlpha = 1;
        }
      });
      ctx.restore();
    }
  };

  // Scatter: method names + values next to the points, and the paper's "faster" / "higher success" arrows.
  var scatterDecor = {
    id: "scatterDecor",
    // A thick line through the points in order of latency, under them (as in the paper's figure).
    beforeDatasetsDraw: function (chart) {
      if (chart.config.type !== "scatter") return;
      var opts = chart.options.plugins.scatterDecor || {};
      if (!opts.line) return;
      var pts = [];
      chart.data.datasets.forEach(function (ds, i) {
        var meta = chart.getDatasetMeta(i);
        if (!meta.hidden && meta.data.length) pts.push({ x: meta.data[0].x, y: meta.data[0].y });
      });
      if (pts.length < 2) return;
      pts.sort(function (a, b) { return a.x - b.x; });
      var ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = opts.line; ctx.lineWidth = chart.width < 560 ? 5 : 6; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath();
      pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.stroke();
      ctx.restore();
    },
    afterDatasetsDraw: function (chart) {
      if (chart.config.type !== "scatter") return;
      var ctx = chart.ctx, area = chart.chartArea, opts = chart.options.plugins.scatterDecor || {};
      var small = chart.width < 560, pos = {}, arrows = opts.arrows || [];
      // A vertical arrow runs up the left edge; its rotated text sits just left of it.
      var ax = area.left + (small ? 8 : 20);
      var band = arrows.some(function (ar) { return ar.kind !== "horizontal"; }) ? { l: ax - 22, r: ax + 6 } : null;
      ctx.save();
      chart.data.datasets.forEach(function (ds, i) {
        var meta = chart.getDatasetMeta(i);
        if (meta.hidden || !meta.data.length) return;
        var pt = meta.data[0], d = ds.data[0];
        pos[ds.key] = { x: pt.x, y: pt.y, targetY: chart.scales.y.getPixelForValue(d.y) };
        // Label placement: `pos` from the data (above | below | left | right), else above (below near the top
        // edge), or right of the point when a centred label would run into the vertical arrow (narrow charts).
        var place = ds.labelPos;
        if (!place) {
          place = pt.y < area.top + 46 ? "below" : "above";
          if (band) {
            ctx.font = "700 " + (small ? "12.5px " : "13.5px ") + FONT;
            var half = ctx.measureText(ds.label).width / 2;
            if (pt.x - half < band.r && pt.x + half > band.l) place = "right";
          }
        }
        var lh = small ? 15 : 16, r = (ds.pointRadius || 8) + 6, tx = pt.x, ty;
        ctx.textAlign = "center";
        if (place === "below") ty = pt.y + r + lh - 2;
        else if (place === "left") { ctx.textAlign = "right"; tx = pt.x - r; ty = pt.y - 2; }
        else if (place === "right") { ctx.textAlign = "left"; tx = pt.x + r; ty = pt.y - 2; }
        else ty = pt.y - r - lh + 4;
        if (ctx.textAlign === "center" && pt.x > area.right - 45) { ctx.textAlign = "right"; tx = pt.x + 12; }
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = ds.isOurs ? ACCENT : INK;
        ctx.font = "700 " + (small ? "12.5px " : "13.5px ") + FONT;
        ctx.fillText(ds.label, tx, ty);
        ctx.fillStyle = ds.isOurs ? ACCENT : TEXT2;
        ctx.font = "600 " + (small ? "12px " : "13px ") + FONT;
        ctx.fillText(fmt(d.y) + "%", tx, ty + lh);
      });
      arrows.forEach(function (ar) {
        var a = pos[ar.from], b = pos[ar.to];
        if (!a || !b) return;
        ctx.strokeStyle = ar.color || INK; ctx.fillStyle = ar.color || INK; ctx.lineWidth = 1.8;
        ctx.font = "700 " + (small ? "12.5px " : "13.5px ") + FONT;
        if (ar.kind === "horizontal") {
          // Follow the source point's animated rise so the arrow and text share its timing and easing.
          var baseY = chart.scales.y.getBasePixel(), distance = a.targetY - baseY;
          var progress = distance === 0 ? 1 : Math.max(0, Math.min(1, (a.y - baseY) / distance));
          var y = baseY + (chart.scales.y.getPixelForValue(ar.y) - baseY) * progress;
          arrow(ctx, a.x - 12, y, b.x + 14, y);
          ctx.textAlign = "center"; ctx.textBaseline = "bottom";
          ctx.fillText(ar.text, (a.x + b.x) / 2, y - 5);
        } else {
          arrow(ctx, ax, a.y, ax, b.y + 12);
          ctx.save();
          ctx.translate(ax - 7, (a.y + b.y) / 2); ctx.rotate(-Math.PI / 2);
          ctx.textAlign = "center"; ctx.textBaseline = "bottom";
          ctx.fillText(ar.text, 0, 0);
          ctx.restore();
        }
      });
      ctx.restore();
    }
  };

  function arrow(ctx, x1, y1, x2, y2) {
    var ang = Math.atan2(y2 - y1, x2 - x1), hl = 8;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(ang - 0.45), y2 - hl * Math.sin(ang - 0.45));
    ctx.lineTo(x2 - hl * Math.cos(ang + 0.45), y2 - hl * Math.sin(ang + 0.45));
    ctx.closePath(); ctx.fill();
  }

  /* ---- chart builders --------------------------------------------------- */

  // A method without numbers in a view (e.g. a baseline evaluated in simulation only) is left out of that view.
  function methodsIn(spec, view) {
    return spec.methods.filter(function (m) { return ((view.series || {})[m.key] || []).length; });
  }

  function barConfig(spec, view) {
    var datasets = methodsIn(spec, view).map(function (m) {
      return {
        label: m.label || m.key,
        key: m.key,
        isOurs: !!m.ours,
        data: (view.series || {})[m.key] || [],
        backgroundColor: m.colors || m.color,
        maxBarThickness: m.colors ? 58 : undefined,
        borderWidth: 0,
        barPercentage: 1.0,
        categoryPercentage: 0.8
      };
    });
    return {
      type: "bar",
      data: { labels: view.groups, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : { duration: 900, easing: "easeOutQuart" },
        layout: { padding: { top: (view.spans || []).length ? 46 : 18, right: 6, left: 2 } },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: INK,
              maxRotation: 0,
              autoSkip: false,
              // On narrow charts, break "Pen: Cup → Table" into two lines instead of rotating.
              callback: function (value) {
                var lab = String(this.getLabelForValue(value));
                if (this.chart.width >= 640) return lab;
                var arrowSplit = lab.split(" → ");
                if (arrowSplit.length === 2) return [arrowSplit[0], "→ " + arrowSplit[1]];
                var w = lab.split(" ");
                if (w.length < 2) return lab;
                var h = Math.ceil(w.length / 2);
                return [w.slice(0, h).join(" "), w.slice(h).join(" ")];
              },
              font: function (c) {
                var lab = c.chart.data.labels[c.index] || "";
                return { size: c.chart.width < 560 ? 10.5 : 12.5, weight: /^(avg|average)/i.test(lab) ? "700" : "500" };
              }
            }
          },
          y: {
            beginAtZero: true, max: spec.y_max || 100,
            ticks: { stepSize: spec.y_step || 20, color: MUTED, callback: function (v) { return v + "%"; } },
            grid: { color: GRID },
            border: { display: false },
            title: { display: !!spec.y_label, text: spec.y_label, color: TEXT2, font: { size: 12.5, weight: "600" } }
          }
        },
        // Very narrow phones (< 360px): drop the y-axis title (the ticks already say %) so bars stay wide enough for labels.
        onResize: function (chart, size) { chart.options.scales.y.title.display = !!spec.y_label && size.width >= TINY; },
        plugins: {
          spanDecor: { spans: view.spans || [] },
          legend: {
            display: spec.legend !== false,
            position: "bottom",
            labels: {
              usePointStyle: true, pointStyle: "rect", padding: 18, color: INK, font: { size: 12.5 },
              // List "ours" first in the legend without changing the bar order.
              sort: function (a, b, data) {
                var oa = data.datasets[a.datasetIndex].isOurs ? 0 : 1, ob = data.datasets[b.datasetIndex].isOurs ? 0 : 1;
                return oa - ob || a.datasetIndex - b.datasetIndex;
              }
            }
          },
          tooltip: {
            backgroundColor: "rgba(26,26,46,0.92)", padding: 10, cornerRadius: 8,
            titleFont: { weight: "700" },
            callbacks: { label: function (c) { return " " + c.dataset.label + ": " + fmt(c.parsed.y) + "%"; } }
          }
        },
        interaction: { mode: "nearest", intersect: true }
      },
      plugins: [spanDecor, barDecor, avgSeparator]
    };
  }

  function scatterConfig(spec, view) {
    var datasets = spec.methods.map(function (m) {
      var mine = (view.points || []).filter(function (p) { return p.method === m.key; });
      var pts = mine.map(function (p) { return { x: p.latency, y: p.success }; });
      return {
        label: m.label || m.key,
        key: m.key,
        isOurs: !!m.ours,
        labelPos: mine.length ? mine[0].pos : undefined,
        data: pts,
        backgroundColor: m.color,
        borderColor: INK,
        borderWidth: 1.6,
        pointStyle: m.ours ? "rectRot" : "circle",
        pointRadius: m.ours ? 11 : 8,
        pointHoverRadius: m.ours ? 13 : 10
      };
    });
    var ticks = spec.x_ticks || [40, 80, 160, 320];
    return {
      type: "scatter",
      data: { datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : { duration: 900, easing: "easeOutQuart" },
        layout: { padding: { top: 8, right: 14, left: 4 } },
        scales: {
          x: {
            type: "logarithmic",
            min: spec.x_min || 28, max: spec.x_max || 600,
            afterBuildTicks: function (axis) { axis.ticks = ticks.map(function (v) { return { value: v }; }); },
            ticks: { color: MUTED, callback: function (v) { return v + " ms"; } },
            grid: { color: GRID },
            border: { display: false },
            title: { display: !!spec.x_label, text: spec.x_label, color: TEXT2, font: { size: 12.5, weight: "600" } }
          },
          y: {
            min: 0, max: 118,
            afterBuildTicks: function (axis) { axis.ticks = [0, 20, 40, 60, 80, 100].map(function (v) { return { value: v }; }); },
            ticks: { color: MUTED, callback: function (v) { return v + "%"; } },
            grid: { color: GRID },
            border: { display: false },
            title: { display: !!spec.y_label, text: spec.y_label, color: TEXT2, font: { size: 12.5, weight: "600" } }
          }
        },
        plugins: {
          legend: { display: false },
          scatterDecor: { arrows: view.arrows || [], line: view.line || spec.line || null },
          tooltip: {
            backgroundColor: "rgba(26,26,46,0.92)", padding: 10, cornerRadius: 8,
            titleFont: { weight: "700" },
            callbacks: {
              title: function (items) { return items.length ? items[0].dataset.label : ""; },
              label: function (c) { return [" Success: " + fmt(c.parsed.y) + "%", " Latency: ≈" + Math.round(c.parsed.x) + " ms"]; }
            }
          }
        },
        interaction: { mode: "nearest", intersect: true }
      },
      plugins: [scatterDecor]
    };
  }

  function summary(spec, view) {
    if (spec.type === "scatter") {
      return (spec.title || "") + " — " + view.name + ": " + (view.points || []).map(function (p) {
        return p.method + " " + fmt(p.success) + "% at about " + Math.round(p.latency) + " ms";
      }).join("; ");
    }
    return (spec.title || "") + " — " + view.name + ": " + methodsIn(spec, view).map(function (m) {
      var s = (view.series || {})[m.key] || [];
      return (m.label || m.key) + " " + view.groups.map(function (g, i) { return g + " " + fmt(s[i]) + "%"; }).join(", ");
    }).join("; ");
  }

  /* ---- wiring ------------------------------------------------------------ */

  function readSpec(card) {
    var json = card.querySelector("script.chart-data"), spec;
    if (!json) return null;
    try { spec = JSON.parse(json.textContent); } catch (e) { return null; }
    return spec && spec.views && spec.views.length ? spec : null;
  }

  // Canvas text is drawn once, so wait for the page font before drawing.
  function whenFontsReady(fn) {
    var f = document.fonts;
    if (f && f.ready && f.status === "loading") f.ready.then(fn, fn); else fn();
  }

  function setup(card) {
    var spec = readSpec(card), canvas = card.querySelector("canvas");
    if (!spec || !canvas) return;
    var chart = null, current = 0;
    // Debugging: ?chartview=1 opens every chart on its second view.
    var want = parseInt((/[?&]chartview=(\d+)/.exec(window.location.search) || [])[1], 10);
    if (want > 0 && want < spec.views.length) current = want;
    var buttons = Array.prototype.slice.call(card.querySelectorAll(".chart-views button"));

    function draw(i, still) {
      current = i;
      var view = spec.views[i];
      if (chart) chart.destroy();
      var cfg = spec.type === "scatter" ? scatterConfig(spec, view) : barConfig(spec, view);
      if (still) cfg.options.animation = false;
      if (cfg.type === "bar" && canvas.parentNode.clientWidth < TINY) cfg.options.scales.y.title.display = false;
      chart = new window.Chart(canvas, cfg);
      canvas.setAttribute("aria-label", summary(spec, view));
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-view") === i)); });
    }
    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        var i = +b.getAttribute("data-view");
        if (i === current && chart) return;
        draw(i);
      });
    });
    // Printing: a chart that was never scrolled into view is drawn first (no animation, so it prints complete).
    window.addEventListener("beforeprint", function () { if (!chart) draw(current, true); });

    if ("IntersectionObserver" in window && !reduceMotion) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) { io.disconnect(); whenFontsReady(function () { if (!chart) draw(current); }); }
        });
      }, { threshold: 0.25 });
      io.observe(card);
    } else {
      whenFontsReady(function () { if (!chart) draw(current); });
    }
  }

  /* ---- fallback: Chart.js did not load (blocked or offline), show the numbers as tables ---------------- */

  function el(tag, text) { var e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; }

  function fallback(card) {
    var spec = readSpec(card), box = card.querySelector(".chart-canvas");
    if (!spec || !box) return;
    var views = card.querySelector(".chart-views");
    if (views) views.hidden = true;
    box.textContent = "";
    box.classList.add("is-fallback");
    spec.views.forEach(function (view) {
      var head, rows;
      if (spec.type === "scatter") {
        head = ["", "Success", "Latency"];
        rows = (view.points || []).map(function (p) {
          var m = spec.methods.filter(function (q) { return q.key === p.method; })[0] || {};
          return [m.label || p.method, fmt(p.success) + "%", "≈" + Math.round(p.latency) + " ms"];
        });
      } else {
        head = [""].concat(view.groups || []);
        rows = spec.methods.map(function (m) {
          var s = (view.series || {})[m.key] || [];
          return [m.label || m.key].concat((view.groups || []).map(function (g, i) {
            return s[i] === null || s[i] === undefined ? "–" : fmt(s[i]) + "%";
          }));
        });
      }
      var table = el("table"), tr = el("tr"), tbody = el("tbody");
      table.className = "chart-fallback";
      if (spec.views.length > 1) table.appendChild(el("caption", view.name));
      head.forEach(function (h) { var th = el("th", h); th.scope = "col"; tr.appendChild(th); });
      table.appendChild(el("thead")).appendChild(tr);
      rows.forEach(function (r) {
        var row = el("tr");
        r.forEach(function (c, k) { var cell = el(k ? "td" : "th", c); if (!k) cell.scope = "row"; row.appendChild(cell); });
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      box.appendChild(table);
    });
  }

  function init() {
    var cards = Array.prototype.slice.call(document.querySelectorAll("[data-chart]"));
    if (typeof window.Chart !== "function") { cards.forEach(fallback); return; }
    window.Chart.defaults.font.family = FONT;
    window.Chart.defaults.color = TEXT2;
    cards.forEach(setup);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
