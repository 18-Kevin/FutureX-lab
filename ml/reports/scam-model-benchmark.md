# FutureX scam-language model benchmark

Generated: 2026-12-10T09:45:51.361Z

## Model

- Version: `fx-sms-logreg-1.0.0`
- Algorithm: hashed unigram + bigram logistic regression (32768 buckets)
- Calibration: Platt scaling fitted on a held-out validation split
- Decision threshold selected on validation: **0.42**
- Output: calibrated probability that a message is scam/spam-like

## Dataset

- **UCI SMS Spam Collection** (Almeida & Hidalgo, 2011)
- Licence: CC BY 4.0
- DOI: https://doi.org/10.24432/C5CC84
- SHA-256 of the pinned TSV: `7d039a24a6083ed9ef0f806ebad56bbb976e3aeb8de05669173bfdc4996c239d`
- Rows: 5574 (747 spam, 4827 ham)
- Split: 3900 train / 836 validation / 838 test, stratified, fixed seed
- Language: English SMS messages. This is **not** a phishing-email or multilingual benchmark.

## Held-out test results

| Metric | Value |
|---|---:|
| Accuracy | 99.05% |
| Precision | 99.07% (95% CI 94.9–99.8%) |
| Recall | 93.81% (95% CI 87.8–97.0%) |
| F1 | 96.36% |
| False positives | 1 / 725 ham messages (0.14%) |
| False negatives | 7 / 113 spam messages (6.19%) |
| Brier score | 0.0094 (lower is better) |
| Expected calibration error (10 bins) | 0.67 percentage points |

Confusion matrix: TP 106, FP 1, TN 724, FN 7.

## Threshold sweep on the test set

| Threshold | Precision | Recall | F1 | False positive rate |
|---:|---:|---:|---:|---:|
| 0.35 | 96.4% | 95.6% | 96.0% | 0.6% |
| 0.42 | 99.1% | 93.8% | 96.4% | 0.1% |
| 0.50 | 100.0% | 92.9% | 96.3% | 0.0% |
| 0.65 | 100.0% | 92.9% | 96.3% | 0.0% |

## Interpretation and limits

- The benchmark measures SMS spam classification, not all fraud. A low false-positive rate on this corpus does not guarantee the same rate on email, chat apps, or other languages.
- The text classifier is one signal in the FutureX engine. Deterministic URL, sender-authentication and manipulation rules can raise or lower the overall verdict.
- Training data is historical (collected up to 2011) and English-only. Out-of-domain performance is unknown until independent evaluation is performed.
- No LLM is used for this score. The model runs offline in Node, the browser extension and the desktop app.
- Re-run with `node ml/train.mjs`; the script verifies the dataset SHA-256 and uses a fixed seed.

## Full engine on the held-out SMS split

The full shared engine was run on the same 838 held-out rows. Treating **Uncertain** and **High risk** as a positive detection:

| Metric | Value |
|---|---:|
| Precision | 88.98% |
| Recall | 92.92% |
| F1 | 90.91% |
| False positives | 13 ham messages |
| False negatives | 8 spam messages |

Counting only **High risk** as a positive detection:

| Metric | Value |
|---|---:|
| Precision | 100.00% |
| Recall | 85.84% |
| F1 | 92.38% |
| False positives | 0 ham messages |
| False negatives | 16 spam messages |

This is an SMS benchmark; it does not establish accuracy on email, social media, or other languages.
