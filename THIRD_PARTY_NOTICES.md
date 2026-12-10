# Third-party notices

FutureX Lab is proprietary software. This file records the third-party
components, data and assets used by the shipped products, together with their
licences. It is provided for attribution and compliance; it does not grant any
licence to FutureX Lab's own code, models or brand.

The generated production-dependency inventory is
[`compliance/THIRD_PARTY_INVENTORY.md`](compliance/THIRD_PARTY_INVENTORY.md).

## Runtime JavaScript dependencies

### Backend web service

| Package | Version | Licence |
| --- | --- | --- |
| `bcryptjs` | 2.4.3 | MIT |
| `cookie-parser` | 1.4.7 | MIT |
| `cors` | 2.8.6 | MIT |
| `dotenv` | 17.4.2 | BSD-2-Clause |
| `express` | 4.22.3 | MIT |
| `express-rate-limit` | 7.5.1 | MIT |
| `helmet` | 7.2.0 | MIT |
| `jsonwebtoken` | 9.0.3 | MIT |
| `nodemailer` | 10.6.4 | MIT-0 |
| `pg` | 8.23.1 | MIT |
| `validator` | 13.15.35 | MIT |

Transitive production dependencies are MIT, ISC, BSD-2-Clause, BSD-3-Clause,
Apache-2.0 (`ecdsa-sig-formatter`), MIT-0, and in the desktop updater chain
Python-2.0 (`argparse`) and BlueOak-1.0.0 (`graceful-fs`, `sax`). Their full
licence texts are available in each package's `node_modules/<package>/LICENSE`
file after `npm install`.

### Windows desktop app

| Package | Version | Licence |
| --- | --- | --- |
| `electron-updater` | 6.8.11 | MIT |

The desktop app bundles **Electron 45.6.2** (MIT) and **Chromium** (BSD-style
and other permissive licences). The installed app includes Electron's
`LICENSE.electron.txt` and `LICENSES.chromium.html`; those files are part of the
installer and must not be removed.

### Browser extension

The Trust Lens extension has no third-party runtime dependencies. Its bundled
engine is built from FutureX Lab source with esbuild, a development-only tool.

## Datasets

**UCI SMS Spam Collection** — Almeida, T. A. and Hidalgo, J. M. G. (2011),
"SMSSpamCollection", UCI Machine Learning Repository.

- Licence: Creative Commons Attribution 4.0 International (CC BY 4.0)
- DOI: <https://doi.org/10.24432/C5CC84>
- Dataset page: <https://archive.ics.uci.edu/dataset/228/sms+spam+collection>
- Licence text: <https://creativecommons.org/licenses/by/4.0/>

The dataset is not redistributed in this repository. `ml/train.mjs` downloads
the pinned archive and verifies its SHA-256 before training. Model training and
benchmark limitations are documented in
[`ml/reports/scam-model-benchmark.md`](ml/reports/scam-model-benchmark.md).

**Arabic SMS Spam Dataset for Machine Learning, Deep Learning, and Cybersecurity Research**, Zenodo record 24934692. CC BY 4.0. FutureX uses this dataset for external evaluation and redistributes only aggregate benchmark results. [Dataset, authors and license](https://zenodo.org/records/24934692)

**Fishing for Smishing** by Agarwal and colleagues, ACM IMC 2025. CC BY 4.0. Used for independent SMS recall measurement. [Paper](https://doi.org/10.1145/3730567.3764431) · [Dataset and license](https://github.com/reportsmishing/Smishing-Dataset-IMC25)

**PhishPLENS**, Zenodo record 23579138. CC BY 4.0. Used for an independent English email comparison. Both independent datasets are referenced through aggregate results. [Dataset, authors and license](https://zenodo.org/records/23579138)

**Phishing Email Curated Datasets** by Arifa I. Champa, Md Fazle Rabbi and Minhaz F. Zibran. CC BY 4.0. FTE 3.1 uses the published `Nazario.csv` phishing subset and the `SpamAssasin.csv` ham subset. [Dataset and requested citations](https://zenodo.org/records/8339691)

**Bengali SMS Smishing Dataset**, MIT, pinned revision `9d7c131cc63187c54dfd069d8070776c82f0be45`. The English smishing, normal and promotional examples are used with additional split separation. Timing and provenance of English benign messages are not established in the source. [Dataset and license](https://huggingface.co/datasets/shariul-islam/bengali-sms-smishing-dataset/tree/9d7c131cc63187c54dfd069d8070776c82f0be45)

The IMC data contributes modern English reports to campaign-separated training and evaluation for 3.1. PhishPLENS contributes English university-inbox data to development and private-inbox data to evaluation. The source files are held outside the repository. [Preparation and SHA-256 pins](ml/reliability-data.py)

## Fonts

The web interface requests the following fonts from Google Fonts. They are
licensed under the **SIL Open Font License 1.1** and are not redistributed as
font files in this repository.

| Font | Project | Licence |
| --- | --- | --- |
| Bricolage Grotesque | <https://fonts.google.com/specimen/Bricolage+Grotesque> | SIL OFL 1.1 |
| Public Sans | <https://fonts.google.com/specimen/Public+Sans> | SIL OFL 1.1 |
| IBM Plex Mono | <https://fonts.google.com/specimen/IBM+Plex+Mono> | SIL OFL 1.1 |
| Instrument Serif | <https://fonts.google.com/specimen/Instrument+Serif> | SIL OFL 1.1 |

SIL OFL 1.1: <https://openfontlicense.org/open-font-license-official-text/>

## Brand assets

The FutureX Lab and Trust Lens icons, logo mark and wordmark are original
project assets generated by `scripts/generate-icons.ps1` from project geometry.
No third-party stock images are shipped in the current interface. Unused stock
photographs from an earlier draft were removed during the licensing audit; see
[`compliance/LICENSING_AUDIT.md`](compliance/LICENSING_AUDIT.md).

## Development-only tools

These tools build, test or package the products and are not part of the
distributed runtime:

| Tool | Licence | Use |
| --- | --- | --- |
| `esbuild` | MIT | Bundles the shared engine for extension and desktop |
| `electron-builder` | MIT | Builds the Windows installer |
| `playwright-core` | Apache-2.0 | Browser and desktop UI tests |
| Electron (development) | MIT | Local development runtime |

`npm audit` covers the JavaScript dependency graph. Development-tool
vulnerabilities do not ship in the installer, but should still be patched.

The separate maintainer-only Content Credentials command invokes the Apache-2.0/MIT `c2patool` 0.29.0 release when installed by the maintainer. The native binary, its signing certificates and sample media are absent from shipped packages. [Official C2PA CLI](https://github.com/contentauth/c2patool/tree/v0.29.0)

## Services

Optional integrations call third-party services only when configured and
consented to:

- **Google Safe Browsing** — link reputation, only when the operator configures
  `GOOGLE_SAFE_BROWSING_KEY` and the user consents. Google's API terms apply.
- **RDAP** — public domain registration data for website credibility checks.
- **Groq / Ollama** — optional explanation generation. No verdict is delegated
  to these services, and no content is sent without the applicable consent or
  operator configuration.
- **SMTP provider** — transactional email configured by the operator.

These services are not bundled with the Software and their terms are separate.
