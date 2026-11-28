# Where these files came from

- `HANDOVER.md`: the Letter Studio handover (as shared by abdul).
- `index.html`: the built single-file Letter Studio, as published on claude.ai ("InfyStrat Letter Studio" artifact, version 1795842238-d7df). It is the artifact's served page, so it starts with the small document wrapper the artifact service adds.
- `assets/`: the two logos the studio build embeds (white logo on navy, lotus), from `infystrat-documents-project/tools/assets/`.

The editable sources described in the handover (`src/head.html`, `src/body.html`, `src/build.py`) and the sample PDFs were not found on this Mac. `index.html` holds the same CSS, markup and JS inline, so it can be split back into `src/` if needed.
