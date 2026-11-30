---
title: "Skipping future prediction hurts generalization"
nav: Motivation
anchor: motivation
order: 2.5

# ---- IDM's relative improvement over FastWAM on LIBERO-PRO (two-stage training), as in the paper's figure. ----
# Each bar is 100 × (IDM − FastWAM) / FastWAM for one perturbation type. `spans` label a run of bars above the
# plot; a span with `mean` also draws the shaded mean level, and `arrow_from` draws the arrow from that bar up to it.
gap_chart:
  title: "FastWAM vs. IDM on LIBERO-PRO"
  y_label: ["IDM relative improvement", "over FastWAM"]
  y_max: 18
  y_step: 5
  legend: false
  methods:
    - key: gap
      label: "IDM over FastWAM"
      color: "#BD7058"
      colors: ["#337F78", "#BD7058", "#BD7058", "#BD7058", "#BD7058"]
  views:
    - name: Two-stage training
      groups: ["None", "Object", "Position", "Semantic", "Task"]
      series:
        gap: [0.9, 6.8, 3.8, 3.5, 15.7]
      spans:
        - { from: 0, to: 0, text: "In-distribution", color: "#337F78" }
        - { from: 1, to: 4, text: "OOD perturbations", color: "#A85A43", mean: 6.0, mean_text: "OOD mean: 6.0%", arrow_from: 0 }
---

<div class="overview">
<div class="overview-chart">
{% include chart.html id="gap" data=page.gap_chart %}
</div>
<div class="takeaways">
<article class="takeaway-card">
<span class="takeaway-eyebrow">In distribution</span>
<h3>FastWAM nearly matches IDM.</h3>
<p>FastWAM predicts actions from features of the current observation alone, skipping the future that IDM generates. On scenes and tasks seen in training, this costs little: IDM is only 0.9% better.</p>
</article>
<article class="takeaway-card">
<span class="takeaway-eyebrow">Out of distribution</span>
<h3>FastWAM falls behind.</h3>
<p>Under unseen objects, positions, instructions, and tasks, the gap grows to 6.0% on average. In unseen DROID environments it is far larger: FastWAM succeeds in 9.2% of simulated trials, against 96.7% for IDM.</p>
</article>
</div>
</div>

The video model itself generalizes to these unseen settings, as IDM’s success shows. Observation-only features fail to transfer that prior to action prediction, which motivates conditioning the policy on a specific future.
