---
title: "What 𝒊WAM imagines"
nav: Imagination
anchor: imagination
order: 5
embedded: true
intro: "For visualization, we decode the future predicted by a single pass through the flow-map video model and compare it with the executed rollout. 𝒊WAM does not generate video during control."
# Each clip is a 2 × 2 grid (top row: the real rollout; bottom row: what 𝒊WAM imagined), shown at its own size.
imagination_videos:
  - task: "Pen: Cup → Table"
    instruction: "take the pen from the cup and place it on the table."
    src: /assets/videos/imagination_pen.mp4
    poster: /assets/videos/imagination_pen_poster.webp
    width: 644
    height: 324
    tags: ["Executed rollout", "Decoded future"]
    note: "Left: exterior camera · right: wrist camera"
  - task: "Blocks → Bowl"
    instruction: "put all the blocks in the bowl."
    src: /assets/videos/imagination_blocks.mp4
    poster: /assets/videos/imagination_blocks_poster.webp
    width: 644
    height: 324
    tags: ["Executed rollout", "Decoded future"]
    note: "Left: exterior camera · right: wrist camera"
---

