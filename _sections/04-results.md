---
title: "Results"
nav: Results
anchor: results
order: 4

# ---- Success rates (bar chart). One list per method, in the order of `groups`. ----
# A method that has no list in a view (π₀.₅ on the real robot) is left out of that view.
success_chart:
  title: "Success rate in unseen environments (DROID)"
  y_label: "Success rate (%)"
  methods:
    - key: FastWAM
      color: "#EE8866"
    - key: pi05
      label: "π₀.₅"
      color: "#BBBBBB"
    - key: IDM
      color: "#77AADD"
    - key: iWAM
      label: "𝒊WAM (ours)"
      color: "#C2496A"
      ours: true
  views:
    - name: Simulation
      groups: ["Cube → Bowl", "Can → Mug", "Banana → Bin", "Average"]
      series:
        FastWAM: [0, 0, 27.5, 9.2]
        pi05: [95, 55, 45, 65.0]
        IDM: [97.5, 92.5, 100, 96.7]
        iWAM: [82.5, 97.5, 100, 93.3]
    - name: Real world
      groups: ["Blocks → Bowl", "Pen: Cup → Table", "Fold Towel", "Average"]
      series:
        FastWAM: [0, 30, 10, 13.3]
        IDM: [85, 85, 70, 80.0]
        iWAM: [75, 95, 85, 85.0]
---

<p class="lead">Across simulated and real-world tasks in unseen environments, 𝒊WAM achieves success rates comparable to IDM and substantially higher than FastWAM.</p>

{% include chart.html id="success" data=page.success_chart %}

