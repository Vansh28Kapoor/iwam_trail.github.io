---
title: "Generalization without explicit future generation"
nav: Overview
anchor: overview
order: 1

# ---- The paper's takeaways (right of the plot). One claim and one supporting sentence each. ----
takeaways:
  - title: "Observation-only features limit generalization."
    text: "With the same pretrained video backbone, an inverse dynamics model (IDM) generalizes to unseen environments using predicted futures, while FastWAM struggles with current observation-only features."
  - title: "Future-specific conditioning does not require explicit future generation."
    text: "𝒊WAM conditions actions on features that encode a particular future, retaining IDM-like generalization with a single video-model pass."

# ---- Success vs. latency (scatter, log-scale latency in ms). ----
# Latencies were read off the paper's success-vs-latency plot (they reproduce its ≈6× annotation);
# replace them with the measured values if you have them (IDM-flow map: 3.9× faster than IDM in the paper's plot). `pos` places a label: above | below | left | right.
latency_chart:
  type: scatter
  title: "Success in unseen environments vs. latency (DROID)"
  x_label: "Latency per action chunk (log scale)"
  y_label: "Success rate"
  x_min: 30
  x_max: 560
  line: "#5b6f95"       # the line joining the points, in order of latency
  methods:
    - key: FastWAM
      color: "#EE8866"
    - key: IDMflow
      label: "IDM-flow map"
      color: "#ffffff"
    - key: IDM
      color: "#77AADD"
    - key: iWAM
      label: "𝒊WAM (ours)"
      color: "#C2496A"
      ours: true
  views:
    - name: Real world
      points:
        - { method: FastWAM, latency: 41, success: 13.3, pos: right }
        - { method: iWAM, latency: 63, success: 85.0, pos: above }
        - { method: IDM, latency: 397, success: 80.0, pos: above }
      arrows:
        - { kind: horizontal, from: IDM, to: iWAM, y: 55, text: "6.3× faster" }
        - { kind: vertical, from: FastWAM, to: iWAM, text: "6.4× success", color: "#a3214f" }
    - name: Simulation
      points:
        - { method: FastWAM, latency: 41, success: 9.2, pos: right }
        - { method: iWAM, latency: 63, success: 91.7, pos: above }
        - { method: IDMflow, latency: 102, success: 92.5, pos: below }
        - { method: IDM, latency: 397, success: 96.7, pos: above }
      arrows:
        - { kind: horizontal, from: IDM, to: iWAM, y: 55, text: "6.3× faster" }
        - { kind: vertical, from: FastWAM, to: iWAM, text: "10× success", color: "#a3214f" }
---

{% include takeaways.html items=page.takeaways chart=page.latency_chart %}

<details class="full-abstract" markdown="1">
<summary>Abstract</summary>

World-action models (WAMs) build policies on pretrained video-generation models, on the premise that predicting how a scene evolves helps determine how to act. However, generating future scenes is expensive for real-time control. This motivates efficient proxies for future imagination, but how to train such proxies without sacrificing action-prediction quality remains unclear. An effective proxy need not generate a high-resolution frame; it only needs to provide enough information to distinguish between possible futures. This leads to the design principle behind 𝒊WAM: rather than denoising an entire future frame, can we condition the action policy on intermediate features from a single video-model evaluation? We show that the answer is yes. Exploiting the reversible dynamics of flow-matching models, we invert each training future into the corresponding latent noise vector. However, a single velocity evaluation at this latent does not necessarily yield informative features for action prediction. We therefore learn a bidirectional flow map that amortizes future-generation computation, enabling a single model evaluation to provide effective conditioning features. At inference, we sample a latent noise vector from the prior and condition the policy using just one video-backbone forward pass. Across simulated benchmarks and real robots, 𝒊WAM recovers the generalization benefits of WAMs while substantially reducing its inference cost.

</details>
