# FutureX detection benchmark

## English SMS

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

Hindi and German have separate automated smoke fixtures for risk, localization and uncertainty. No independent, license-verified Hindi or German corpus is used here. English still needs a separately sourced contemporary campaign and benign corpus with distinct sender, domain and time splits. Arabic needs a corpus with independently adjudicated scam and benign labels before a phishing claim. Media provenance needs separately labeled, licensed forensic test sets and cryptographic validation before any reliability claim. None of the SMS measures establishes the accuracy of image, video, policy or website analysis.

## Reproduction

```sh
node ml/train.mjs --audit
node ml/evaluate-arabic.mjs /path/to/ARA_SMS_Dataset_Final.csv
```

The scripts verify source checksums. Arabic evaluation uses Python 3 for CSV parsing. Both reports store aggregate metrics and omit message content. The UCI source is [Almeida and Hidalgo, SMS Spam Collection, CC BY 4.0](https://doi.org/10.24432/C5CC84).
