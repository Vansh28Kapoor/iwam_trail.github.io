---
title: "Rollouts in Unseen Settings"
nav: Rollouts
anchor: videos
order: 2
# One group per setting; each group has one tab per task. A tab shows the task on the left and one row
# of cards on the right: baselines first, ours last. `description` is shown next to the clips and read out by
# screen readers. The files are recorded at 1×; every clip plays at `video_rate`, unless it sets its
# own `rate` (the real-world clips, both methods, play at 2×). The speed is shown as a badge in the corner.
video_rate: 1
video_groups:
  - name: DROID Simulation
    tasks:
      - task: "Cube → Bowl"
        instruction: "put the cube in the bowl."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/sim_cube_bowl_fastwam.mp4
            poster: /assets/videos/sim_cube_bowl_fastwam_poster.webp
            description: "keeps losing its grip on the cube."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/sim_cube_bowl_iwam.mp4
            poster: /assets/videos/sim_cube_bowl_iwam_poster.webp
            description: "carries the cube into the bowl."
      - task: "Can → Mug"
        instruction: "put the can in the mug."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/sim_can_mug_fastwam.mp4
            poster: /assets/videos/sim_can_mug_fastwam_poster.webp
            description: "reaches into the mug and never grasps the can."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/sim_can_mug_iwam.mp4
            poster: /assets/videos/sim_can_mug_iwam_poster.webp
            description: "lowers the can into the mug."
      - task: "Banana → Bin"
        instruction: "put banana in the bin."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/sim_banana_bin_fastwam.mp4
            poster: /assets/videos/sim_banana_bin_fastwam_poster.webp
            description: "drops the banana outside the bin."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/sim_banana_bin_iwam.mp4
            poster: /assets/videos/sim_banana_bin_iwam_poster.webp
            description: "lowers the banana into the bin."
  - name: DROID Real-World
    tasks:
      - task: "Blocks → Bowl"
        instruction: "put all the blocks in the bowl."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/fail_blocks.mp4
            poster: /assets/videos/fail_blocks_poster.jpg
            rate: 2
            description: "places two blocks, then stalls over the bowl."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/hero_blocks.mp4
            poster: /assets/videos/hero_blocks_poster.jpg
            rate: 2
            description: "places all three blocks."
      - task: "Pen: Cup → Table"
        instruction: "take the pen from the cup and place it on the table."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/fail_pen.mp4
            poster: /assets/videos/fail_pen_poster.jpg
            rate: 2
            description: "grabs the cup instead of the pen."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/hero_pen.mp4
            poster: /assets/videos/hero_pen_poster.jpg
            rate: 2
            description: "lifts the pen out and sets it on the table."
      - task: "Fold Towel"
        instruction: "fold the towel."
        videos:
          - method: FastWAM
            status: failure
            src: /assets/videos/fail_towel.mp4
            poster: /assets/videos/fail_towel_poster.jpg
            rate: 2
            description: "hovers over the towel edge without grasping it."
          - method: 𝒊WAM (ours)
            status: success
            src: /assets/videos/hero_towel.mp4
            poster: /assets/videos/hero_towel_poster.jpg
            rate: 2
            description: "grasps the edge and folds the towel over."
---

{% assign imagination = site.sections | where: "anchor", "imagination" | first %}
<p class="lead">Both FastWAM and 𝒊WAM are trained on the same DROID demonstrations, with the same pretrained backbone initialization and action-expert architecture. The rollouts below compare their behavior in environments unseen during training.</p>

{% include showcase.html id="rollouts" groups=page.video_groups rate=page.video_rate imagination=imagination %}
