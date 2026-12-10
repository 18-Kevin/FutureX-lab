# FutureX detection benchmark

## FTE 3.0 grouped English SMS

The 5,100 template representatives from UCI were partitioned into 3,569 training, 534 lexical validation, 115 fusion calibration, 116 decision validation and 766 test messages. The test set contains 90 spam and 676 ham messages with zero normalized-template overlap with training and validation. Semantic and campaign overlap can remain. Five cross-fit folds kept the lexical training samples separate from the predictions that prepared fusion features. Architecture selection used pooled two-fold validation log loss with calibration fit on the opposite fold. Every candidate had 100% high-risk F1 on the small decision validation set, so validation F1 could not rank them. The final score thresholds came from the middle of the widest best-F1 interval under the validation false-positive cap. [Dataset](https://doi.org/10.24432/C5CC84) · [Aggregate report](ml/reports/fte3-benchmark.json)

| Method | Validation log loss | Test precision | Test recall | Test F1 | FP | FN |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| FTE 2.1 with grouped lexical fit | — | 100.00% | 80.00% | 88.89% | 0 | 18 |
| Grouped lexical classifier alone | — | 96.43% | 90.00% | 93.10% | 3 | 9 |
| FTE 2.1 exploratory learned fusion | — | 100.00% | 87.78% | 93.49% | 0 | 11 |
| 3.0 score and probability stack | 0.01093 | 100.00% | 86.67% | 92.86% | 0 | 12 |
| 3.0 additive logistic fusion | 0.01371 | 100.00% | 86.67% | 92.86% | 0 | 12 |
| 3.0 logistic fusion with interactions | 0.01373 | 100.00% | 86.67% | 92.86% | 0 | 12 |
| **3.0 boosted stumps, selected** | **0.00566** | **100.00%** | **86.67%** | **92.86%** | **0** | **12** |

The table treats high as positive and forces English. The paired bootstrap range for the F1 gain over FTE 2.1 was +1.19 to +7.53 percentage points across 2,000 resamples. The interval describes this held-out sample and the fitted models. Treating high and uncertain together yielded 78.39% F1. The selected engine issued 31 uncertain verdicts, all ham. FTE 2.1 issued 49 uncertain verdicts, including eight spam. This shift leaves 12 spam messages rated low, up from 10. The observed zero high-risk false positives has a sample size of 676 ham.

With auto language and the shipped fallback, FTE 3.0 achieved 94.12% high-risk F1, with 80 true positives, zero false positives and ten misses. The auto mode comparison using the same grouped lexical fit on both scoring paths gave 92.86% F1 versus 88.89%. The installed fallback uses the historical lexical weights, whose old training split overlaps this test. The shipped 94.12% figure documents runtime behavior and has that additional limitation.

For the 729 test messages eligible in forced English, the selected model's Brier score was 0.0088 and its ten-bin ECE was 1.02 percentage points. The stack measured 0.0134 and 1.37 points on the same subset. The lexical classifier's 0.0123 Brier and 0.74-point ECE cover all 766 messages. Fusion measured 0.003 ms p95 for the decision, including its eligibility check, on warmed in-process predictions. Evidence collection and the lexical pass measured 0.190 ms p95. Timing excludes cold start, network, storage and rendering.

The historical split and the first external aggregate were inspected during exploratory development. An initial tie-breaking experiment picked score stacking and achieved 92.22% high-risk F1. The revised protocol used calibration to choose among tied architectures. Before adding the regression guard, the validation-selected stumps reached 94.80% on the forced-English replay, with one high-risk false positive. A separate existing regression fixture exposed a high-risk result on an ordinary reply request with only lexical evidence. The guard keeps the prior low band when textual rule and URL evidence are absent. The shipped comparison reran all four candidates with the same guard. The observed accuracy does not establish performance on unseen campaigns. [Stacked generalization](https://doi.org/10.1016/S0893-6080(05)80023-1) · [Gradient boosting](https://doi.org/10.1214/aos/1013203451)

## Independent corpora

**IMC 2025 smishing reports.** The linked file contributed 22,077 eligible English labeled reports, reduced to 14,869 template representatives with zero UCI template overlap. High-risk recall in the shipped automatic mode increased from **7.20% to 32.54%**. In the shared grouped-model, forced-English comparison, it increased from 8.08% to 32.92%. About two thirds of reports still received no high-risk verdict. The corpus is positive-only for this evaluation, so email and SMS false-positive rates cannot be inferred from it. [Paper](https://doi.org/10.1145/3730567.3764431) · [Pinned data](https://github.com/reportsmishing/Smishing-Dataset-IMC25/blob/a6175560b57387199871e51fbef6bc523d2516b4/dataset/final_dataset_output.csv)

**PhishPLENS email.** The independent comparison used 191 distinct English messages with 121 labeled phishing and 70 ham. The plain-text or HTML-derived text, subject and selected headers were scored offline. There were zero verdict changes and no messages qualified for fusion. Both runs measured 25.50% high-risk F1, with 19 true positives, nine false positives and 102 misses. This quantifies a weak email baseline and measures fallback stability. [Dataset](https://zenodo.org/records/23579138) · [Aggregate report](ml/reports/fte3-email-regression.json)

## Historical FTE 2.1 English SMS audit

The original row-wise UCI benchmark reported 96.36% classifier F1 and 90.91% engine F1 with uncertain and high counted as positive. The audit found 82 exact test-to-train duplicate messages, 90 matching normalized templates in training, and 97 matching templates in training or validation. The split removed duplication only for template variants captured by the stated normalization. Semantic or campaign overlap can remain.

The grouped experiment retains 5,100 representatives from the 5,574 original rows. The 766-row test partition contains 90 spam and 676 ham examples. Zero template groups overlap with training or validation. The two fusion candidates use separate fit and decision subsets. The bundled model was left in place while the grouped model was evaluated independently.

| Method | Precision | Recall | F1 | FP | FN |
| --- | ---: | ---: | ---: | ---: | ---: |
| Grouped language classifier | 96.43% | 90.00% | 93.10% | 3 | 9 |
| FTE 2.1, high only, with grouped language model | 100.00% | 80.00% | 88.89% | 0 | 18 |
| Logistic calibration of FTE score | 92.86% | 86.67% | 89.66% | 6 | 12 |
| Logistic fusion of FTE score and language probability | 100.00% | 87.78% | 93.49% | 0 | 11 |

FTE 2.1 abstained on 49 of 766 rows (6.40%), including 8 spam. If all uncertain verdicts count as a positive prediction, F1 is 75.83% with 41 FP and 10 FN. The grouped rerun without the new insufficient-evidence abstention had 20 uncertain rows and 87.91% F1 under the same high-or-uncertain policy. High-risk classifications were identical. The additional uncertainty asks for context on short messages without which the engine has minimal evidence. The high-only and high-or-uncertain views reflect different user decisions.

The classifier Brier score is 0.0123 and its 10-bin expected calibration error (ECE) is 0.74 percentage points. Learned fusion Brier is 0.0141 and ECE is 1.79 points. FTE scores and coverage estimates are not probabilities. Zero observed high-risk false positives on 676 ham messages does not establish a zero false-positive rate in use. Latency is measured in-process and excludes network, storage, cold start and browser rendering. See the JSON report for local latency and intervals. [Grouped benchmark results](ml/reports/fte-grouped-audit.json)

## Independent Arabic SMS

The CC BY 4.0 Arabic SMS Spam Dataset contains 28,429 Egyptian SMS messages collected during 2020–2023, including 3,324 spam messages. The audit evaluated the published rows with the current engine and reports the dataset's spam label, which includes unsolicited promotions and is broader than phishing or scams. Arabic mode recognized none as high risk. With uncertain counted as positive, precision was 1.29%, recall 2.14% and F1 1.61%, with 5,451 FP and 3,253 FN. The engine abstained on 19.42% of rows. Auto language selection and forced Arabic produced the same result. Arabic SMS spam detection is not release-ready. [Dataset and attribution](https://zenodo.org/records/24934692) · [Arabic benchmark results](ml/reports/fte-arabic-audit.json)

## Remaining evaluation gaps

A separately sourced contemporary SMS corpus with benign controls is needed to measure false alarms under current traffic. Sender, domain and time splits would test campaign generalization. Email scoring needs separate training and validation. Hindi and German have smoke fixtures and need independent labeled corpora. Arabic still requires an independently adjudicated phishing and benign corpus before any production-grade detection claim. Media, policy and website analyzers have separate evaluation requirements.

## Reproduction

```sh
node ml/train-fte3.mjs --data /path/to/SMSSpamCollection.tsv --independent /path/to/final_dataset_output.csv
node ml/evaluate-fte3-email.mjs /path/to/PhishPLENS.zip
node ml/train.mjs --audit
node ml/evaluate-arabic.mjs /path/to/ARA_SMS_Dataset_Final.csv
```

The scripts verify the source checksums. Independent dataset parsing uses Python 3. Reports contain aggregate metrics and omit message content. The first command prints research results. Add `--publish` to write the generated 3.0 artifacts and report after the checked promotion criteria pass.
