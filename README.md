# goldie

App Store screenshot and preview-video generator for iOS apps — with a live
design studio in the browser.

**Live studio (GitHub Pages):** [https://magare.github.io/goldie/](https://magare.github.io/goldie/)

The studio renders your store page in the browser: screenshots framed in a
device bezel, on your background, with your copy — switch templates, bezels,
fonts, and per-tile text styling on the fly.

## Requirements

- macOS with Xcode and iOS simulators
- [Bun](https://bun.sh) 1.3+ and Node 20+ (Node only for the published CLI)
- ffmpeg (for preview videos)

## Run locally

```bash
bun install
bun run studio
```

The studio opens at [http://localhost:4321](http://localhost:4321). It reads
`goldie.config.ts` — copy `goldie.config.example.ts` and point its scenes at
your app (flows recorded with [argent](https://github.com/software-mansion/argent)).

### Things you can do in the studio

- Upload screenshots straight from the dashboard — each one lands where a
  simulator capture would, gets fitted to the device's exact store size, and
  shows up framed in its tile
- Edit headline/subhead text per scene and locale, with per-block styling:
  color, weight, italic, and size (what you see is what exports)
- Pick backgrounds, bundled fonts, templates (editorial, showcase, magazine,
  storyboard, dynamic, or your own layout sequence) and bezels
  (17-pro-silver/blue/orange, screen-only, or custom art)
- Drag tiles into order, open any tile full size, and export the finished set

### CLI

```bash
bun run doctor    # check tools, simulators and flows
bun run capture   # replay flows on a simulator, record raw captures
bun run frame     # render store-ready screenshots (6.9" 1320×2868)
bun run preview   # join recorded clips into a preview video (886×1920 H.264)
bun run all       # capture → frame → preview → verify
```

Output lands in `out/`, per locale. Design choices made in the studio are
saved to `goldie.design.json` and shape CLI runs too, so exports match what
you designed.

## Publish the studio to GitHub Pages

```bash
bun run deploy:pages
```

Builds the studio as a static site (no saving, uploads or exports there —
it's a viewer), bundles it with your current design and captures, and pushes
the `gh-pages` branch. The site is served under the repo's subpath, derived
from the origin remote.

## Development

```bash
bun test          # unit tests
bun run check     # biome lint + format
bun run build     # build the published CLI + studio bundle
```

## Credits

Forked from [kacperkapusciak/goldie](https://github.com/kacperkapusciak/goldie)
(MIT), originally created at Software Mansion.

## License

[MIT](LICENSE)
