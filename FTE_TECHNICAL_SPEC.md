# FutureX Trust Engine 3.0

Copyright © 2026 FutureX Lab. Third-party material retains its own license and attribution.

## Runtime and scope

FTE shares an offline JavaScript core across the website, desktop app and Trust Lens extension. It extracts manipulation cues, sender and domain evidence, and language patterns. The website can add URL reputation with consent. Results retain versioned evidence, recommended actions and the existing 0–100 score bands. The web assistant can explain an owned saved report through a read-only path.

FTE 3.0 runs learned fusion for English samples of up to 80 whitespace-delimited words with a usable lexical prediction, no recognized sender headers and a worst URL rule score below 55. Auto language detection and language overrides use the same eligibility check. Email with sender headers, strong URL evidence, longer input and unvalidated languages keep the previous scoring path and its previous lexical artifact where applicable. The rules for Hindi, German and Arabic are unchanged. Language selection is independent of interface locale. A short input with no usable evidence receives an insufficient-evidence verdict regardless of language.

## Learned features and fusion

The lexical classifier uses sparse, normalized hashed unigrams and bigrams. The model computes `z = b + w · x`, then calibrates `p = σ(az + c)`. Training uses AdaGrad, inverse class-frequency weighting and validation log loss for early stopping. The 3.0 lexical artifact uses a template-grouped split of historical English SMS. Five folds produce out-of-fold lexical predictions for fusion training, so a fusion training message never receives a lexical prediction from a fit that saw its template.

The experiments use bounded lexical logits, saturated raw rule points, log message length, URL weight and the position of existing cues. Pressure and requested action contribute only within the same punctuation-delimited clause, weighted by `max(0, 1 − distance / 120)`. A separate proximity feature measures protective language near a request. Interaction features represent shared positive text evidence, disagreement between rules and lexical evidence, nearby protective language, and concurrence between action and link signals. The clause approximation uses capped position matches. It does not parse quotations or infer intent.

The trainer compares logistic stacking on the old score and lexical probability, logistic fusion on individual evidence, logistic fusion with the interaction features, and Newton gradient boosting of shallow decision stumps. The boosted model bounds complexity to 56 one-split trees, uses shrinkage of 0.13, and requires at least 40 training examples on either side of a split. Validation chooses the architecture before held-out scoring. The shipped stumps selected lexical probability and message length from the candidate features. The benchmark records how the contextual candidates performed. The evidence path and decision checks still combine rules, context-independent URL evidence, the lexical model and learned scoring. [Benchmark and methodology](DETECTION_BENCHMARK.md)

## Calibration and conflicting evidence

A logistic transform of the selected fusion margin estimates the historical corpus's SMS spam label for eligible inputs. Validation sets high and low cutoffs, leaving a band where the engine asks for verification. Fusion's `smsSpamProbability` is a diagnostic. A higher value ranks the selected SMS sample as more like labeled spam. The 0–100 display score maps the low, uncertain and high bands to 0–25, 26–57 and 58–100. The separate confidence label summarizes evidence coverage and is capped at medium for learned uncertainty.

The learned result can move the legacy verdict in either direction. If a high legacy score included a high-severity rule, disagreement with a low learned prediction yields uncertainty. A low legacy score stays low when lexical evidence is the sole signal. These checks operate after calibration. Their presence means an individual verdict can differ from the calibrated SMS label probability. Sender-header claims can be fabricated and missing metadata limits coverage. Optional consented web reputation remains a separate step.

## Computational cost

The runtime selects one lexical model per message and lazily initializes its weight lookup. Fusion evaluates bounded features and at most 56 split comparisons. Context features are computed only within the learned path's structural scope. Both lexical artifacts are distributed to preserve offline fallback behavior. The bundled engine measures about 1 MB, and the compressed extension package measures about 353 KiB. Timing and coverage measurements are recorded with the benchmark. [Measurements](DETECTION_BENCHMARK.md)

## Provenance and intellectual property

Writing-style observations, image metadata, document structure and container markers are descriptive. C2PA handling surfaces markers. Signature, issuer trust and manifest verification are separate work. The video workflow is limited to container metadata.

The code and documented implementation are FutureX Lab contributions. The training data and cited methods have separate provenance. A novelty search, inventorship determination and patentability opinion remain outside this record. Bundled rules and weights are inspectable. Reputation credentials, account administration, private evaluation material and production data belong outside public distributions. [Data attribution](THIRD_PARTY_NOTICES.md)
