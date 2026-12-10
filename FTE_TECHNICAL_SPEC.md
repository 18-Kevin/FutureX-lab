# FutureX Trust Engine 2.1

Copyright © 2026 FutureX Lab. All rights reserved for material owned by FutureX Lab. Third-party material retains its own license and attribution.

## Evidence and verdicts

FTE has a shared JavaScript core for the website, desktop and Trust Lens. It extracts sender-header, domain and language signals. The web backend can add consented URL reputation. The desktop and browser extension can run the local engine without an account or a connection. The hosted analyzers require a session. Each result carries a version, signal descriptions, the verdict and suggested actions.

The statistical layer represents text as a sparse, normalized vector of hashed unigram and bigram features. The fitted logistic model computes a logit `z = b + w · x`. The calibration layer applies a second logistic transform `p = σ(az + c)`. Training uses inverse class-frequency weighting, AdaGrad and held-out log loss for early stopping. Platt scaling and the language threshold are fitted on validation data. The bundled model was trained on historical English SMS. Hindi, German, Arabic and predominantly non-Latin unsupported text bypass that model. Unknown, Latin-only text can use it as a fallback. Language selection and the interface locale are separate inputs.

The deterministic fusion transforms rule points `r` to `100 × (1 − exp(−r/50))`, routes the language term through a clipped and length-adjusted contribution, and scales URL and sender scores by 0.82 and 0.88. These bounded components are combined as `100 × (1 − product(1 − eᵢ/100))`. The engine adds up to eight points for corroborating categories and subtracts up to fourteen for protective signals. The result rounds to an integer in 0–100. The thresholds are 58 for high risk and 26 for uncertain. An input with fewer than five words and no applied statistical model, URL, sender or manipulation categories produces an insufficient-evidence abstention. The score still reflects the evidence that was available. Evidence coverage is a heuristic, not a calibrated probability for the final verdict.

These contributions can correlate. The formula ranks risk without assuming the result is a probability of harm. Sender claims in pasted headers can be fabricated, HTTPS does not establish reputation, and missing links or metadata limit the assessment. A reputation match can add server-side evidence through the website only, when permitted. The assistant displays a saved verdict and evidence through an ownership-checked read path. Optional AI general guidance has no write path to an analysis.

## Experimental fusion

The audit retrains a separate text model on one representative per normalized message template. It compares the current deterministic fusion, a logistic transform of its score and a logistic model that also gets the language probability as a separate input. The fit and decision thresholds use distinct subsets before held-out evaluation. [Detection benchmark](DETECTION_BENCHMARK.md)

The 2.1 release retains the existing risk weights. The learned fusion improved English SMS F1 on this experiment, while showing worse probability calibration than the standalone classifier and leaving email, multilingual and URL risk untested. A promotion decision requires external evaluation, including benign controls, operating thresholds and a harm analysis.

## Provenance

Writing-style observations, image metadata, container markers and document structure are descriptive evidence. They cannot show who produced content or that metadata is genuine. Current C2PA handling detects markers and does not verify a signature, issuer trust or a complete manifest. The video workflow inspects container metadata and does not infer editing or synthesis from frames or audio.

## IP review record

Reviewable contributions include cross-signal evidence objects and localized explanations, evidence-coverage abstention, consent-bound reputation enrichment and consistent offline verdict logic. Preserve versioned commits and reproducible evaluation records for counsel. No novelty search, inventorship determination or patentability opinion was performed. The signed distribution can establish package origin. It cannot keep bundled rules, weights or binaries confidential. Server reputation credentials, account and admin logic, and private testing material stay on the server. Keep production secrets and customer data out of a repository visibility change or distribution package.
