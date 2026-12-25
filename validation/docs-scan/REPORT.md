# Page to Lesson — Claude integration and real document scan check

## Claude integration status

The running Page to Lesson preview was restarted with the native Anthropic adapter selected for both vision and teaching and model `claude-haiku-5-5`. No valid private `ANTHROPIC_API_KEY` was installed in this workspace at the time of the test. The exposed chat key was not repeated, saved, or tested. `/api/capabilities` returned `vision:false, teaching:false`, so the live preview correctly used local OCR. **The provider integration is installed/configured for Anthropic but no live Claude response was verified.** The existing server data was not reset. The 66 Node tests passed including native Claude request-shape and response-validation tests using simulated responses. See [secure rerun steps](../../PHASE6_CLAUDE_RERUN.md).

## Actual document and method

Used printed pages 1 and 2 of the public educational document USGS Circular 1139, *Ground Water and Surface Water: A Single Resource*, [1](https://pubs.usgs.gov/circ/circ1139/pdf/circ1139.pdf). Rendered those pages to 1836 × 2376 JPEGs (216 DPI equivalent), so Page to Lesson saw pixels only; it did **not** receive or read the PDF’s embedded text for the OCR run. Tested a two-page PDF excerpt separately, below the file-size cap. No real student data, private files, or native camera photo were used. This was a rasterized document scan test, not a physical phone camera test.

| Test | Observed result |
| --- | --- |
| Actual local OCR via running Page to Lesson `/api/analyze`, two full-page JPEGs together | **HTTP 200**, about **5.17 s** on the recorded run. Both pages separately attributed. Page 1: 1,325 OCR characters; page 2: 2,202. Both also returned 200 individually. |
| Transcription spot check | **7 of 8 selected visible phrases** recovered. The phrase “evaporation and transpiration” was not preserved as a contiguous phrase. The two-column page layout caused some lines to be interleaved. These anchors are a spot check, not accuracy for the whole document; chart/diagram meaning was not extracted. |
| Interpretation and correction | OCR-only output did not identify a topic on its own. It asked what to study; a manual topic (“Groundwater and surface water”) was accepted and confirmed through the API. No AI semantic interpretation or Claude lesson was claimed. |
| Direct PDF through the HTTP API | **HTTP 415** for a 110,598-byte excerpt. The app currently accepts **still JPG, PNG, and WebP** educational uploads, not direct PDF input. |
| Direct PDF through the preview UI | The picker showed the expected “Choose a JPG, PNG or WebP photo” validation message. |
| Full-page JPEGs through the preview UI in Chromium touch emulation | **Reliability failure on these attempts:** the two-page picker flow returned **HTTP 503** in repeated attempts; a single full-page picker attempt also returned **503 / “The text reader needs a moment…”** in 21.8 s. A retry at reduced resolution (1,500 px on the long edge) also returned 503 for the two-page upload. Inspection shows the browser sends the original selected files, without client-side resizing or re-encoding. This specific 503 is emitted when the local OCR reader throws; the underlying exception was not captured, so the root cause was not isolated. The same original files worked through Page to Lesson’s API checks, so the browser path for this document is **not** marked passed. This is not evidence of failure on physical Android or every document. |

Results: [API output](results.json) · [single-page browser result](browser-1-page.json). The report does not redistribute the original PDF or raster images.

## Reproduction

Download the linked PDF into a temporary folder. Using `pypdfium2` and Pillow, render zero-indexed PDF pages 8 and 9 at `scale=3`, save them as `usgs-page-1.jpg` and `usgs-page-2.jpg` in that folder, and save those same two pages as `usgs-two-page-excerpt.pdf`. Start Page to Lesson with live credentials absent. Then use:

```sh
node validation/docs-scan/test.mjs /path/to/temporary/pages
node validation/docs-scan/browser.mjs /path/to/temporary/pages 1
# Optional browser retry with both pages:
node validation/docs-scan/browser.mjs /path/to/temporary/pages 2
```

The browser runner requires Playwright and Chromium. The API runner refuses to upload this corpus if live vision is enabled, so the local OCR test cannot accidentally send the document to a provider.

### Live Claude topic check

Privately set a fresh `ANTHROPIC_API_KEY` in the workspace `.env` or process environment (not in Git or chat). Then run:

```sh
node --env-file-if-exists=.env validation/docs-scan/live-topic.mjs /path/to/temporary/pages
```

The runner forces Anthropic vision, uses actual rasterized public pages via the app's upload and OCR path, and tests each page plus both together. It records model topic, candidates, summary and page-attributed anchor checks without sending a suggested topic or making a manual correction. An automatically detected topic requires the app's `confirm` state; asking the learner to supply a topic is not a pass. Inspect the transcript and summary against the source before treating any keyword match as a correct interpretation. `live-topic-results.json` is local-only and ignored by Git. Latest attempt: **blocked before sending any request** because the Anthropic secret was not set.
