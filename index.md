---
layout: default
# ---------------------------------------------------------------------------
# Hero: title, authors, links. The text below the front matter is the TL;DR
# under the buttons. Sections live in _sections/*.md.
# ---------------------------------------------------------------------------
title: "𝒊WAM: Efficient Action Prediction from World Models without Explicit Future Prediction"
brand: "𝒊WAM"
subtitle: "Efficient Action Prediction from World Models without Explicit Future Prediction"

authors:            # add `url:` to link a name to a homepage
  - name: Vansh Kapoor
    url: "https://vansh28kapoor.github.io/"
  - name: Max Sobol Mark
    url: "https://maxsobolmark.com/"
  - name: Sreyas Venkataraman
    url: "https://vsreyas.github.io/"
  - name: Max Simchowitz
    url: "https://msimchowitz.github.io/"
  - name: Aviral Kumar
    url: "https://aviralkumar2907.github.io/"
affiliations:
  - Carnegie Mellon University

links:              # links with an empty url are hidden (unless `soon: true`); `primary: true` = filled crimson button
  - name: arXiv
    icon: arxiv
    url: "https://arxiv.org/abs/2611.33141"
    primary: true
  - name: Code
    icon: code
    url: ""
    soon: true      # greyed-out "Coming Soon!" button; add the url and delete this line when the code is public
---

**TL;DR** World-action models (WAMs) generalize well, but generating videos during inference makes them slow. We show that existing methods for speeding up WAMs sacrifice the very generalization that made them appealing in the first place. Instead, 𝒊WAM provides future-specific information to the action policy in a single forward pass through the video model, without generating video—preserving generalization while reducing latency 6-fold.
