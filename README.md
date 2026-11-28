# iWAM project page

Source of the project page for **iWAM: Efficient Action Prediction from World Models without Explicit Future Prediction**,
served by GitHub Pages at **https://vansh28kapoor.github.io/iwam_trail.github.io/**.

A plain Jekyll site that GitHub Pages builds automatically on every push to `main`. **All text and numbers live in
Markdown files**, so you can edit them directly on github.com (pencil icon); the site rebuilds in about a minute.

## Where things are

| What | File |
| --- | --- |
| Title, authors, arXiv / Code buttons, TL;DR | `index.md` |
| Overview: the success-vs-latency plot **and its numbers**, the two takeaways, collapsible abstract | `_sections/01-overview.md` |
| Rollout videos, iWAM vs. FastWAM (`video_groups:`) | `_sections/02-videos.md` |
| Method (the two requirements, their animations, round-trip videos, training / inference animation) | `_sections/03-method.md` |
| Results (bar chart **and its numbers**) | `_sections/04-results.md` |
| "What 𝒊WAM imagines" tab within Rollouts (`imagination_videos:`) | `_sections/05-imagination.md` (embedded, not a standalone section) |
| BibTeX | `_sections/06-citation.md` |
| Colors, fonts, spacing | `assets/css/site.css` (variables at the top; Inter is self-hosted in `assets/fonts/`) |
| Link-preview text and image | `description:` in `_config.yml`, `assets/img/og_image.jpg` (1200×630) |
| Animations | `_includes/anim-specificity.html`, `_includes/anim-alignment.html`, `_includes/anim-pipeline.html`, `assets/js/flow-anim.js`, `assets/css/anim.css` |

**Links.** In `index.md`, the hero has two buttons: arXiv (`primary: true` makes it filled crimson) and Code. A button
with an empty `url` is hidden unless it has `soon: true` (Code, for now), which shows a greyed "Coming Soon!" button.
Add `url:` under an author to link their name.

## Editing

Each section file starts with front matter: `title` (heading; `""` for none), `nav` (label in the top bar), `anchor`
(link id) and `order` (position). Sections alternate white / grey backgrounds automatically. Keep paragraphs short.

- **Takeaways**: two cards to the right of the plot (`takeaways:` in `01-overview.md`, each a `title` and `text`).
  Give each card one claim and one supporting sentence; avoid repeating the same conclusion in later sections.
- **Charts**: the scatter's numbers are under `latency_chart:` in `01-overview.md` (one point per method; `pos` moves
  its label; `arrows:` draws the "6.3× faster" arrow at height `y`), the bar chart's under `success_chart:` in
  `04-results.md` (one list per method, in the order of `groups`; a method without a list in a view is left out of that
  view). Hovering a bar or point shows its value. **Typed by hand, so update them too when the numbers change:** the
  arrow text, the "about 6× lower latency" in the TL;DR (`index.md`) and in `description:` (`_config.yml`), and the
  "about 6× faster" line drawn into the link-preview image `assets/img/og_image.jpg` (regenerate that image).
  Add `?chartview=1` to the URL to open every chart on its second view.
- **Rollout videos** (`02-videos.md`): `video_groups:` is a list of settings (Real robot, Simulation); each has `tasks`,
  shown as tabs. A task has an `instruction` and `videos` (cards left to right, baselines first): `method`,
  `status` (`success`/`failure`), `src`, `poster`, and a short `description` for screen readers. Every clip plays at
  `video_rate`.
- **Key-idea diagram** (`_includes/key-idea.html`): demonstration → its noise → same future, against random noise →
  a different future. Never label an arrow with a pass count. Its three frames are `assets/img/key/tongs_end_*.jpg`.
- **Tabbed videos** (`roundtrip_videos:` in `03-method.md`): the same comparison as clips; a list with `label`, `src`,
  `poster`, `ratio`, `caption`, and optional `columns` (labels above the video, `status: ok | bad` colors them).
- **Imagination videos** (`imagination_videos:` in `05-imagination.md`): task tabs live under the third Rollouts view. Clips retain their native `width` × `height`; narrow screens scroll horizontally instead of resizing them.
- **Videos** play once while on screen and hold their final frame. Their pause/play button allows manual replay.
- **Single figure / video:**
  `{% include figure.html src="/assets/img/x.webp" alt="..." caption="..." %}` and
  `{% include video.html src="/assets/videos/x.mp4" poster="/assets/videos/x_poster.webp" ratio="16 / 9" caption="..." %}`.
- **Centered intro paragraph:** `<p class="lead">...</p>`.
- Raw HTML blocks must start at the beginning of a line with blank lines around them.

## Adding media

Images go in `assets/img/`, videos in `assets/videos/`. Encode videos as H.264 MP4 with `+faststart` and make a poster:

```bash
ffmpeg -i input.mp4 -an -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p -movflags +faststart assets/videos/name.mp4
ffmpeg -ss 0.5 -i assets/videos/name.mp4 -frames:v 1 poster.png && cwebp -q 80 poster.png -o assets/videos/name_poster.webp
```

## Preview locally (optional)

GitHub Pages uses Jekyll 3.10. With Ruby 3.3 (`brew install ruby@3.3`; Ruby 4 cannot build one dependency):

```bash
bundle install
bundle exec jekyll serve --livereload      # then open http://127.0.0.1:4000/iwam_trail.github.io/
```

Animation debugging: add `?flowstep=3&static=1` or `?pipeline=idm&static=1` (`fastwam`, `idm`, `iwam`) to the URL; `iwamAnim.pipeline.seek(ms)` in the console freezes a frame.

## Deploying

Push to `main`; in the repository settings → **Pages**, set the source to **Deploy from a branch → `main` / `(root)`**.
`_config.yml` sets `theme: null` on purpose: GitHub's default theme would otherwise override the site's CSS.
