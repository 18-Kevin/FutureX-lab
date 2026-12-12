# FutureX detection benchmark

## Research-only Arabic SMS comparison

The pinned Egyptian Arabic spam corpus has two labels and is primarily
from 2020–2023. Arabic lexical folding removed diacritics and normalized
alef forms. Normalized text, phrase ends and linked domains formed groups
before splitting. Fit, early stop, calibration, threshold selection and
test used disjoint groups. The IMC Arabic reports were reserved as a
separate positive-only source. No tested key crossed partitions.

| Method | Grouped F1 | Grouped precision / recall | Grouped FP / FN | Grouped malicious low | External high / 55 | External malicious low |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| FTE 3.1.1 | 0.00% | — / 0.00% | 0 / 445 | 0 | 0 | 0 |
| Arabic words | 98.00% | 97.13% / 98.88% | 13 / 5 | 5 | 16 | 39 |
| Arabic subwords | 98.44% | 97.78% / 99.10% | 10 / 4 | 4 | 19 | 35 |
| Arabic graph | 98.66% | 97.79% / 99.55% | 10 / 2 | 2 | 18 | 36 |

The 4,001-row grouped test contains 445 spam and 3,556 benign messages.
The graph's grouped false-alarm rate was 0.28%, Brier was 0.00258, ECE
was 0.25 percentage points and p95 inference time was 0.151 ms on this
runner. All three research arms used a 128 KiB packed weight table. FTE
abstained on the entire grouped test. External precision and calibration
cannot be estimated from positive-only reports. The graph missed 37 of
55 reports and falsely reassured on 36. Its historical spam score
does not support a release change. Hindi, Hinglish and German still
lack verified matched control cohorts for this experiment.
[Full metrics](ml/reports/faeg-arabic-study.json) · [Arabic corpus](https://zenodo.org/records/24934692) · [IMC source](https://doi.org/10.1145/3730567.3764431)

See [reproduction notes](ml/faeg/README.md#arabic-research).

## FAEG decision-policy ablation

The original and matched-guard arms share fitted graph weights, calibration
and cutoffs. The matched arm uses the shipped FTE decision guard. In the
unchanged holdouts, all 11 extra SMS false alarms came from cases with weak
corroboration. Six of seven extra email false alarms had weak corroboration.
The seventh contained protective wording. Applying the guard eliminated
eight SMS false alarms and three email false alarms but also removed
11 genuine SMS alerts and one genuine email alert.

| Held-out set | Decision | Precision | Recall | F1 | False alarms | Misses | Malicious low |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SMS, 345 rows | FTE 3.1.1 | 93.23% | 88.57% | 90.84% | 9 | 16 | 0 |
| | FAEG original | 86.49% | 91.43% | 88.89% | 20 | 12 | 1 |
| | Matched guard | 90.70% | 83.57% | 86.99% | 12 | 23 | 1 |
| | Per-source cap | 90.70% | 83.57% | 86.99% | 12 | 23 | 1 |
| | Adaptive attenuation | 91.34% | 82.86% | 86.89% | 11 | 24 | 1 |
| Private email, 47 rows | FTE 3.1.1 | 80.00% | 44.44% | 57.14% | 2 | 10 | 0 |
| | FAEG original | 50.00% | 50.00% | 50.00% | 9 | 9 | 0 |
| | Matched guard | 57.14% | 44.44% | 50.00% | 6 | 10 | 0 |
| | Per-source cap | 57.14% | 44.44% | 50.00% | 6 | 10 | 0 |
| | Adaptive attenuation | 57.14% | 44.44% | 50.00% | 6 | 10 | 0 |

The SMS false-alarm rate moved from 9.76% to 5.37% under attenuation.
Uncertainty rose from 31.59% to 37.68%. SMS Brier changed from 0.07314
to 0.07310, and ECE increased from 7.88 to 7.95 points. On private email,
Brier rose from 0.31928 to 0.32263 and ECE rose from 30.28 to 33.56 points.
The graph retains 64.25 KiB of weights per channel. The original and
adaptive SMS p95 were 0.2725 ms and 0.2727 ms in the same offline run.
Email prohibits low-risk decisions, so its zero malicious low verdicts
follow from the decision policy. [Full ablation](ml/reports/faeg-policy-study.json)

The separate CEAS08 holdout contributed 32,596 deduplicated historical
emails under the pinned curated corpus license. Its label is spam, which
includes content outside the product phishing definition. Every associated
campaign component was excluded from fitting, calibration and decision
selection. Of 271 extra original graph false alarms, 246 came from
body-only email without corroboration. The matched guard cut the overall
false-alarm rate from 1.74% to 0.34%, while recall fell from 4.80% to 0.12%.
The weighted guard had 0.62% false alarms and 0.27% recall. It improved
Brier from 0.28868 to 0.26155 without producing an acceptable operating
point. FTE recall was 0.06%. These results identify a source and task shift
rather than validating phishing recall on an inbox. The matched modern
email cohort still has only 29 benign controls. The adaptive policy does
not replace FTE 3.1.1. [Held-out replay](ml/reports/faeg-policy-ceas08.json) · [Curated corpus](https://zenodo.org/records/8339691)

### Partially pooled evidence calibration

The exploratory CEAS08 replay compared the pooled source-capped graph with
two additional calibrators. The structured-risk stratum had one positive
and zero controls in each channel, so its fit fell back to the pooled
parameters. Using the availability of a sender header or parsed URL produced
37 positive and three benign SMS observations and 59 positive and 12 benign
email observations in the corresponding calibration stratum. The decision
fold selected the thresholds under the same source caps.

| Cohort | Method | Precision | Recall | F1 | FP | FN | Malicious rated low | Brier |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| English SMS, 345 rows | FTE 3.1.1 | 93.23% | 88.57% | 90.84% | 9 | 16 | 0 | .05975 |
| | Pooled graph | 90.70% | 83.57% | 86.99% | 12 | 23 | 1 | .07314 |
| | Evidence availability | 90.08% | 84.29% | 87.08% | 13 | 22 | 1 | .07369 |
| Private email, 47 rows | FTE 3.1.1 | 80.00% | 44.44% | 57.14% | 2 | 10 | 0 | .26471 |
| | Pooled graph | 52.94% | 50.00% | 51.43% | 8 | 9 | 0 | .35192 |
| | Evidence availability | 52.94% | 50.00% | 51.43% | 8 | 9 | 0 | .35932 |

The availability arm traded one SMS false alarm for one fewer missed scam
relative to the pooled graph. It worsened Brier and expected calibration
error on both cohorts. Its SMS and email p95s were 0.228 ms and 2.991 ms
on this runner. The graph weight table is shared, with two affine parameter
pairs for the availability arm. Both candidate fits used campaign-separated
folds. The published cohorts were already examined, and CEAS08 labels spam
rather than phishing. The results support keeping FTE 3.1.1 in production.
[Aggregate results](ml/reports/faeg-policy-stratified.json) · [Reproduction](ml/faeg/README.md)


## FAEG source-holdout experiment

| Cohort | Method | Precision | Recall | F1 | FP | FN | Malicious rated low | Uncertain | Brier |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| English SMS, 345 messages | FTE 3.1.1 | 93.23% | 88.57% | 90.84% | 9 | 16 | 0 | 122 | .0597 |
| | Word logistic | 84.77% | 91.43% | 87.97% | 23 | 12 | 1 | 117 | .0784 |
| | Subword logistic | 87.59% | 90.71% | 89.12% | 18 | 13 | 1 | 114 | .0750 |
| | Additive nodes | 87.07% | 91.43% | 89.20% | 19 | 12 | 1 | 110 | .0741 |
| | FAEG | 86.49% | 91.43% | 88.89% | 20 | 12 | 1 | 109 | .0731 |
| Private-inbox email, 47 messages | FTE 3.1.1 | 80.00% | 44.44% | 57.14% | 2 | 10 | 0 | 37 | .2647 |
| | Word logistic | 37.04% | 55.56% | 44.44% | 17 | 8 | 0 | 20 | .3686 |
| | Subword logistic | 47.37% | 50.00% | 48.65% | 10 | 9 | 0 | 28 | .3260 |
| | Additive nodes | 47.37% | 50.00% | 48.65% | 10 | 9 | 0 | 28 | .3237 |
| | FAEG | 50.00% | 50.00% | 50.00% | 9 | 9 | 0 | 29 | .3193 |

High is the positive class. Uncertain counts as a miss for recall.
The English SMS source includes 205 controls at uncertain collection dates.
The email set has 29 real benign controls. FAEG reduced SMS misses by 4 and
email misses by 1 but also produced 11 and 7 more false alarms. It falsely
reassured on one SMS. The graph lost to additive fusion on SMS F1 and
improved on it by one fewer email false alarm. Its memory table was 64.25 KiB
per channel versus 128 KiB for FTE. Held-out p95 timings were 0.353 ms versus
0.358 ms for SMS and 5.740 ms versus 5.538 ms for email on this machine.
The benchmark process peaked at 1,193,660 KiB while holding training
features and rows. That is process-wide research memory. The lookup sizes
measure the inference coefficients. Brier and ECE compare model-eligible
rows, 72% of SMS and 94% of email. ECE was 7.88 versus 7.61 points for SMS
and 30.28 versus 30.56 points for email.

The separate grouped mixed-source set has 2,863 SMS and 318 emails. Graph F1
there was 94.59% SMS and 94.38% email. FTE measured 94.54% and 31.25%.
Corpus mixture, source cues and overlap with the historic FTE fit make this
set unsuitable for a release claim. The source holdouts were collected
separately and fully withheld from the new experiment. Earlier FTE work
reported them, so the comparison remains exploratory. Preserve FTE 3.1.1.
[Reproduction and model](ml/faeg/README.md) · [All metrics](ml/reports/faeg-1.json)


## FTE 3.1.1 runtime replay

FTE 3.1.1 changes the representation of the in-memory weight tables. Training, calibration, feature extraction and decision thresholds are identical to FTE 3.1.0. Across 36,275 corpus rows, both runtimes returned identical results after excluding the engine version field. The full two-channel lookup allocation fell from 512 KiB to 256 KiB. Model files are unchanged. [Aggregate replay](ml/reports/fte311-runtime-replay.json)

After 150 warm-up rows, alternating the order of the two runs gave p50 latencies of 0.1915 ms for 3.1.0 and 0.1910 ms for 3.1.1. The p95 was 1.6239 ms for 3.1.0 and 1.6438 ms for 3.1.1. These are in-process measurements from one machine. They establish memory savings with similar observed latency.

The replay is a compatibility check. Its rows include training and validation sources, so its pooled statistics are unsuitable for a new accuracy claim. The IMC German, Hindi and Arabic source-tagged slices are positive-only. Automatic high-risk recall on them was 12/810, 21/175 and 0/58 respectively. The automatic route applied the English model to 6 German-tagged and 21 Hindi-tagged rows, exposing limitations in language identification on collected messages. There were zero low verdicts in these three slices. Precision, cross-source calibration and multilingual deployment coverage remain unverified.

```sh
mkdir -p /path/outside/repo/fte31-baseline
git archive 55f0084 shared/detection | tar -x -C /path/outside/repo/fte31-baseline
node ml/replay-runtime.mjs /path/outside/repo/fte31-baseline /path/outside/repo/examples.jsonl
```

## FTE 3.1 deployment candidate

High is the positive decision. Uncertain prompts verification and counts as a miss for high-risk recall. **False reassurance** counts labeled malicious messages rated low, separately from messages directed to verify. All counts use the shipped thresholds and replay the exact FTE 3.0 comparator on the same inputs. The earlier 32.54% SMS recall and 25.50% email F1 used wider collections with different partitions. [Machine-readable report](ml/reports/fte31-reliability.json)

| Evaluation | Model | Precision | Recall | F1 | FP | FN | Uncertain | False reassurance |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| IMC English campaigns, 2,311 reports | FTE 3.0 | — | 29.68% | — | — | 1,625 | 49 | 1,576 |
| IMC English campaigns, 2,311 reports | FTE 3.1 | — | **91.56%** | — | — | 195 | 183 | 12 |
| English SMS study, held-out campaigns, 345 messages | FTE 3.0 | 84.31% | 30.71% | 45.03% | 8 | 97 | 27 | 93 |
| English SMS study, held-out campaigns, 345 messages | FTE 3.1 | **93.23%** | **88.57%** | **90.84%** | 9 | 16 | 122 | 0 |
| PhishPLENS private-inbox email, 47 messages | FTE 3.0 | 36.36% | 22.22% | 27.59% | 7 | 14 | 19 | 7 |
| PhishPLENS private-inbox email, 47 messages | FTE 3.1 | **80.00%** | **44.44%** | **57.14%** | 2 | 10 | 37 | 0 |

The IMC slice contains reported suspicious messages only. Among its 804 banking and 280 government impersonation reports, low-risk classifications fell from 552 and 199 respectively to zero. Across all 2,311 reports, the 12 remaining lows include delivery, reply lures, other reports and ordinary spam. The English SMS study includes 205 labeled benign or promotional controls, so high-risk false alarms went from 3.90% to 4.39%. Its source card identifies labels and languages. The provenance and collection dates of those particular English controls are insufficiently documented for live traffic claims. The 29 private-inbox ham messages are contemporary observed controls. The email high-risk recall interval is wide at 24.56–66.28% by the nominal Wilson calculation. Email's 37 uncertain results include 27 ham. [IMC corpus](https://doi.org/10.1145/3730567.3764431) · [SMS study](https://huggingface.co/datasets/shariul-islam/bengali-sms-smishing-dataset/tree/9d7c131cc63187c54dfd069d8070776c82f0be45) · [PhishPLENS](https://zenodo.org/records/23579138)

The older UCI spam slice is a separate tradeoff. High-risk recall fell from 98.95% to 56.84% and F1 from 99.47% to 71.05%. Labeled positives rated low remained at one, and 40 of the 41 misses became uncertain. The old bundle had training overlap with UCI, making its headline comparison optimistic. UCI labels also include spam that is broader than phishing. The 3.1 UCI split has zero observed train-to-test campaign key overlap. Wider controls are needed to estimate real-world SMS false alarms and measure how users respond to increased uncertainty.

## Architecture comparison

| Channel and candidate | Validation F1 | F1 on second evaluation set | High-risk FP on second set | High-risk FN on second set |
| --- | ---: | ---: | ---: | ---: |
| SMS concept and structure | 59.69% | 65.22% | 15 | 65 |
| SMS hashed words | 95.00% | 90.30% | 7 | 19 |
| **SMS word, subword and evidence fusion** | **95.38%** | **90.84%** | **9** | **16** |
| Email concept and structure | 22.22% | 28.57% | 0 | 15 |
| Email hashed words | 76.92% | 48.28% | 4 | 11 |
| **Email word, subword and evidence fusion** | **76.92%** | **57.14%** | **2** | **10** |

The second SMS evaluation set is the English portion of a multilingual study, held apart by campaign from its development partition. The second email set is the private-inbox subset, held out from university, Nazario and SpamAssassin training. The email fusion won its validation F1 tie on Brier score. On the second evaluation sets, Brier and ten-bin ECE were 0.0597 and 7.61 points for SMS, and 0.2647 and 30.56 points for email. These metrics apply to model-eligible cases. Cross-source email probability estimates have substantial calibration error. On the grouped test sets the p95 for feature-to-model-decision time was about 0.41 ms for SMS and 4.22 ms for email. Evidence extraction p95 was about 0.16 ms and 1.52 ms. These are warmed Node timings with no I/O. [Aggregate report and model sizes](ml/reports/fte31-reliability.json)

## Data separation and known limitations

SMS development combines UCI, contemporary IMC reports and the SMS study's development splits. Email development combines phishing-labeled Nazario, ham-labeled SpamAssassin and university-inbox phishing and ham. The email corpus is pseudonymized and strips live malicious destinations. For email and SMS, normalized templates, leading and trailing phrase frames and non-shared linked domains form connected groups. No observed group key crosses train, validation, test and the second evaluation set. The email private set intersected one large component through common linked domains and frames. This removed 3,624 pooled development records before training, primarily historical ham. Approximate group keys cannot exclude every semantic variant or unseen common campaign. Reported proportions describe these samples, not deployment prevalence.

The first prototype used no English SMS study development controls. Its false alarms on held-out English study controls were too high. Later trials added campaign-separated development controls and a stricter warning band when evidence comes from wording alone. An existing benign regression fixture uncovered a remaining invoice false alarm and led to the final guard. An end-to-end fixture also exposed a body-only invoice false alarm in the email path. A pasted email without sender evidence now requires corroboration for a model warning. Independent aggregate results were seen during development. The final headline scores therefore include exploratory reuse of evaluation sources, despite the absence of fitted examples or threshold tuning on those labeled held-out rows. A fresh prospective deployment benchmark remains necessary.

## Hindi, German, Arabic and mixed language

| IMC reports | Count | FTE 3.0 rated low | FTE 3.1 rated low | Shared semantic research high warnings |
| --- | ---: | ---: | ---: | ---: |
| Hindi | 157 | 120 | 0 | 69 |
| German | 575 | 506 | 0 | 153 |
| Arabic | 55 | 48 | 0 | 11 |

The multilingual concept model was trained on English data only. Its research warnings on the positive-only slices cannot establish precision. Release mode retains only locally supported warnings and required verification on the rest. It issued one high-risk Hindi verdict, four German and zero Arabic on these slices. The separately sourced Arabic corpus has 25,105 ham and 3,324 spam. FTE 3.1 abstained on all 28,429 rows, with zero learned coverage and zero high-risk recall. Hinglish script and transliteration checks have regression fixtures. A suitable independent positive and benign Hinglish corpus remains unavailable. [Arabic data and release replay](ml/reports/fte31-arabic.json)

## Reproduction

Run the preparation command with the pinned files and the optional research dependency `pyarrow`. Keep the resulting message JSONL outside Git. The source links and checksums are recorded in the notices and preparation script. `--publish` exports only candidates that passed the recorded gates. The reports contain aggregates and omit message text.

```sh
python ml/reliability-data.py --sms SMSSpamCollection.tsv --imc final_dataset_output.csv \
  --nazario Nazario.csv --ham SpamAssasin.csv --phishplens PhishPLENS.zip \
  --scenario-train train-00000-of-00001.parquet \
  --scenario-validation validation-00000-of-00001.parquet \
  --scenario-test test-00000-of-00001.parquet > /path/outside/repo/examples.jsonl
node ml/benchmark-reliability.mjs /path/outside/repo/examples.jsonl --publish
node ml/evaluate-arabic.mjs ARA_SMS_Dataset_Final.csv
```

## Historical FTE 3.0 grouped English SMS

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

## FTE 3.0 evaluation gaps

A separately sourced contemporary SMS corpus with benign controls is needed to measure false alarms under current traffic. Sender, domain and time splits would test campaign generalization. Email scoring needs separate training and validation. Hindi and German have smoke fixtures and need independent labeled corpora. Arabic still requires an independently adjudicated phishing and benign corpus before any production-grade detection claim. Media, policy and website analyzers have separate evaluation requirements.

## Historical reproduction

```sh
node ml/train-fte3.mjs --data /path/to/SMSSpamCollection.tsv --independent /path/to/final_dataset_output.csv
node ml/evaluate-fte3-email.mjs /path/to/PhishPLENS.zip
node ml/train.mjs --audit
node ml/evaluate-arabic.mjs /path/to/ARA_SMS_Dataset_Final.csv
```

The scripts verify the source checksums. Independent dataset parsing uses Python 3. Reports contain aggregate metrics and omit message content. The first command prints research results. Add `--publish` to write the generated 3.0 artifacts and report after the checked promotion criteria pass.
