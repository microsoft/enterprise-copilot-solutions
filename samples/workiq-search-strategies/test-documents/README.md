# Synthetic test documents

Every document here is **entirely fictitious**: "Northwind" and all its rules, amounts, people and places are invented to test search and document reading. Each page carries a "synthetic test document" notice. Do not apply them.

The PDFs were produced from the JSON sources in [`../demo/usecase`](../demo/usecase/) with [`build-docx.mjs`](../demo/usecase/build-docx.mjs), then exported to PDF with Word to freeze pagination. Use the PDFs: Work IQ keeps page numbers for PDFs, but exposes a DOCX as a few text blocks.

| Folder | Files | Pages | Used by |
|---|---|---|---|
| [`manual`](manual/) | Travel and expense manual v2, French and English | 35 each | Q1-Q7 |
| [`multidoc`](multidoc/) | Amendment 2027-1 and zones and approvers grid, French and English | 3 each | Q6, Q7 (with the manual) |
| [`tiers`](tiers/) | Three French decoy policies (purchasing, seminars, fleet) and a 200-page consolidated compendium | 32-36, 200 | B/C tier series |

## Upload

Upload the PDFs to SharePoint document libraries the signed-in user can read, wait for Work IQ to index them (this can take a while; a `retrieve` for a title should return the file), then point a scope profile at the library root URL in `../demo/scopes.local.json`.

**Basic comparison.** Put the manual and the two companion documents in one language into one library, for example the site's `Shared Documents`, and use it as the `project-docs` profile.

**Tier series** (French documents). Create one library per tier and name the profile `palier-<series>`; the series label appears in the metrics export.

| Library | Profile | Upload |
|---|---|---|
| `PalierS1` | `palier-S1` | `manual/…Manuel Voyages et Frais 2027 v2…` |
| `PalierS3` | `palier-S3` | S1 + `multidoc/…Avenant 2027-1…` + `multidoc/…Grille des zones…` |
| `PalierS6` | `palier-S6` | S3 + the three decoy policies in `tiers/` (`Charte Flotte`, `Guide Seminaires`, `Politique Achats`) |
| `PalierLong` | `palier-long` | `tiers/…Recueil consolide des politiques 2027…` only |

The profile must be a site or a library, not a folder.

## Regenerate

From [`../demo`](../demo/), after `npm ci`:

```powershell
node usecase/make-multidoc.mjs     # amendment and grid JSON (FR/EN); adds Q6 and Q7 to the manuals
node usecase/make-tiers.mjs        # decoy policies and compendium JSON (FR); deterministic
node usecase/build-docx.mjs usecase/northwind-voyages.json "Northwind manual.docx"
node usecase/build-docx.mjs usecase/tiers/northwind-achats-2027.json "Northwind purchasing.docx"
```

Pass any use-case JSON in `usecase/` or `usecase/tiers/` to `build-docx.mjs`, then open the DOCX in Word and save it as PDF. Graded page numbers come from the JSON, so keep one JSON page per PDF page.
