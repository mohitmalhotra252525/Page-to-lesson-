# Phase 6 evidence: sources and reproduction

Only public educational source material and audit-authored fixtures are in this directory. No user screenshots, student records, real child photos, provider secrets, or application database are included. Images are test inputs, not production lesson content. The reference sources were not added to the app or to a provider prompt.

| Files | Attribution / preparation |
| --- | --- |
| `01-textbook.jpg`, `04-labelled-science.jpg`, `07-science-graph.jpg`, `12-rotated-no-exif.jpg` through `15-dark.jpg` | [1](https://openstax.org/books/college-physics/pages/27-5-single-slit-diffraction), *College Physics*, Paul Peter Urone and Roger Hinrichs, OpenStax/Rice University, §27.5. 01 is a rasterized short excerpt of the section, 04 a resized Figure 27.22, and 07 Figure 27.23 with an audit heading. Cases 12–15 modify case 01. Retained here for noncommercial validation under the source page’s stated noncommercial/share-alike conditions; see the source licensing notice. |
| `02-handwritten.jpg` | Srinivasa Ramanujan’s handwritten manuscript, [3](https://commons.wikimedia.org/wiki/File:Ramanujan's_%22Master_Theorem%22_page.jpg), Wikimedia Commons public-domain scan. Re-encoded to JPEG. A challenging historical sample, not a proxy for every contemporary handwriting style. |
| `05-geography-map.jpg` | USGS world plate boundaries/volcanoes map, [3](https://commons.wikimedia.org/wiki/File:Map_plate_tectonics_world.gif), Wikimedia Commons source marks it as public domain (USGS work); re-encoded from GIF to supported still JPEG, without upscaling. |
| `03-calculation.jpg`, `06-weather-table.jpg`, `08-unlabelled-balance.jpg`, `09-two-topics.jpg`, `10-hindi.jpg`, `11-cropped-calculation.jpg`, `16-low-resolution.jpg` | Newly authored synthetic arithmetic, data table, illustration, mixed-topic passage and Hindi passage; crop/low-resolution derived from these. Not manually prepared production lessons; they are inputs and references for the audit. |
| Case 17 | A two-file request using 06 (readable) and 15 (dark); no extra image file. |

## Run

From the workspace root after `npm ci`:

```sh
npm test
node validation/phase6/upload-audit.mjs
node validation/phase6/safety-audit.mjs
node validation/phase6/browser-audit.mjs
```

The two live-independent HTTP runners start private loopback servers. The browser runner needs Playwright/Chromium (`PLAYWRIGHT_MODULE` and `PLAYWRIGHT_BROWSERS_PATH` can point at an existing installation). The bundled corpus can be run directly. To regenerate it using Python/Pillow and system FreeSerif/DejaVu fonts, `build-corpus.py` takes a directory containing `slit.webp` (OpenStax Fig. 27.22), `diffraction-graph.webp` (Fig. 27.23), `manuscript.jpg` and `map.gif` from the sources above. Keep licensing/attribution with the derived test materials.

The `evidence/` folder contains raw holdout observations, screenshot evidence, browser metrics and the final automated logs. The mocked planner HTTP response in `browser-audit.mjs` is test-only and explicitly excluded from AI quality scoring.
