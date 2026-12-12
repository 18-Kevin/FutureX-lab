"""Prepare pinned public text corpora locally. The output contains raw text; keep it outside Git."""
import argparse
import csv
from email import policy
from email.parser import BytesParser
import hashlib
from html.parser import HTMLParser
import io
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit
import zipfile

PINS = {
    'sms': '7d039a24a6083ed9ef0f806ebad56bbb976e3aeb8de05669173bfdc4996c239d',
    'imc': '1bbd1e9e82c3ea023112207b80da268a5c4a07d2353c2b0898360ab037fa9a64',
    'nazario': 'b8fbc4158fbdfaff1ed98584c43d72e283c6352d7ade4d457d34c1d79488d184',
    'ham': '3bfe8f8abff89f69a98456be50413c2fcb20a476141116dd84ee1507b980c00e',
    'phishplens': '0074fea6e653a280ba826e4a1b635687b96ec3bfd0d9294fe60e20a0d6e9f83e',
    'scenario_train': '9fb92ea7e185297f4dd66442a7ed5f11ffc82d501c1ca2ea38385f430b9fe18e',
    'scenario_validation': 'a6a652087bbc328618cc39720a3ec66be53e106d9184dcf83791bc4da705a1fc',
    'scenario_test': '2719d61aaf82b4b38e256e7e0d5ecee4a19588a7f522b863c713a435d0dffa31',
}
CEAS_PIN = '22375e7d5f5a8229dbe987914ee9b3705656c590038662a7df6054629b376074'
URL = re.compile(r"\b(?:https?://|www\.)[^\s<>\"']+", re.I)
ADDRESS = re.compile(r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b', re.I)
SHARED = {'example.com', 'example.org', 'example.net', 'google.com', 'microsoft.com', 'youtube.com', 'facebook.com', 'linkedin.com', 'wikipedia.org', 'bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'github.io', 'pages.dev', 'duckdns.org', 'wordpress.com', 'wixsite.com'}
MULTIPART = {'co.uk', 'org.uk', 'gov.uk', 'co.in', 'com.au', 'co.za', 'co.nz', 'com.br', 'com.mx', 'com.sg'}


def signature(text):
    text = unicodedata.normalize('NFKC', text).lower()
    text = URL.sub(' urltoken ', ADDRESS.sub(' emailtoken ', text))
    text = re.sub(r'\b[\w-]*\d[\w-]*\b', ' numbertoken ', text)
    return ' '.join(re.findall(r'[^\W_]+', text))[:4000]


def fingerprints(text):
    key = signature(text)
    domains = set()
    for match in URL.findall(text):
        try:
            host = (urlsplit(match if '://' in match else 'http://' + match).hostname or '').rstrip('.').lower()
        except ValueError:
            continue
        parts = host.split('.')
        tail = '.'.join(parts[-2:])
        domain = '.'.join(parts[-3:]) if tail in MULTIPART else tail
        if domain and domain not in SHARED and len(parts) >= 2:
            domains.add(domain)
    # Exact normalized templates and fixed-length phrase frames catch campaigns with rotating links.
    words = key.split()
    frames = set()
    if len(words) >= 14:
        frames.update((' '.join(words[:10]), ' '.join(words[-10:])))
    return {f't:{key}', *(f'd:{d}' for d in domains), *(f'f:{f}' for f in frames)}


def row(source, channel, language, label, text, headers='', kind=''):
    return {'source': source, 'channel': channel, 'language': language, 'label': label,
            'text': (headers + '\n\n' + text if headers else text)[:20000],
            'kind': kind, 'key': signature(text), 'campaign': sorted(fingerprints(text))}


class VisibleHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('style', 'script'):
            self.hidden += 1
        if not self.hidden and tag == 'a':
            self.parts.extend(value for name, value in attrs if name == 'href' and value and value.lower().startswith(('http://', 'https://')))

    def handle_endtag(self, tag):
        if self.hidden and tag in ('style', 'script'):
            self.hidden -= 1

    def handle_data(self, value):
        if not self.hidden:
            self.parts.append(value)


def email_body(body):
    if not re.search(r'<(?:html|body|div|a|p)\b', body, re.I):
        return body
    visible = VisibleHTML()
    visible.feed(body)
    return ' '.join(visible.parts)


def phishplens(path):
    with zipfile.ZipFile(path) as archive:
        for subset in ('university', 'private'):
            with archive.open(f'{subset}/labels_{subset}.csv') as manifest:
                items = list(csv.DictReader(io.TextIOWrapper(manifest, encoding='utf-8-sig')))
            for item in items:
                if item['language'] != 'en' or item['classification'] not in ('phishing', 'ham'):
                    continue
                data = archive.read(f"{subset}/EN/{item['file']}")
                message = BytesParser(policy=policy.default).parsebytes(data)
                part = message.get_body(('plain', 'html'))
                body = part.get_content() if part else ''
                if part and part.get_content_type() == 'text/html':
                    body = email_body(body)
                subject = ' '.join(str(message.get('Subject', '')).splitlines())
                headers = '\n'.join(f'{name}: ' + ' '.join(str(value).splitlines())
                                    for name in ('From', 'Reply-To', 'Return-Path', 'Authentication-Results', 'Received-SPF')
                                    for value in message.get_all(name, []))
                yield row(subset, 'email', 'en', int(item['classification'] == 'phishing'), f'{subject}\n{body}', headers)


def data(args):
    with args.sms.open(encoding='utf-8-sig') as messages:
        for line in messages:
            label, sep, text = line.rstrip('\n').partition('\t')
            if sep and label in ('ham', 'spam'):
                yield row('uci', 'sms', 'en', int(label == 'spam'), text)
    with args.imc.open(encoding='utf-8-sig', newline='') as messages:
        languages = {'English': 'en', 'Hindi': 'hi', 'German': 'de', 'Arabic': 'ar'}
        for item in csv.DictReader(messages):
            if item['language'] in languages and item['scam_type'].strip() and item['text'].strip():
                yield row('imc', 'sms', languages[item['language']], 1, item['text'], kind=item['scam_type'])
    for path, source, label in [(args.nazario, 'nazario', 1), (args.ham, 'spamassassin', 0)]:
        with path.open(encoding='utf-8-sig', newline='') as messages:
            for item in csv.DictReader(messages):
                if item['label'] != str(label) or not item['body'].strip():
                    continue
                text = f"{item['subject']}\n{email_body(item['body'])}"
                # Headers are included only in the contemporary email corpus. The lexical model only sees subject and body.
                yield row(source, 'email', 'en', label, text)
    yield from phishplens(args.phishplens)
    if args.ceas_holdout:
        with args.ceas_holdout.open(encoding='utf-8-sig', newline='') as messages:
            for item in csv.DictReader(messages):
                if item['label'] in ('0', '1') and item['body'].strip():
                    yield row('ceas08', 'email', 'en', int(item['label']),
                              f"{item['subject']}\n{email_body(item['body'])}", kind='historical-spam')

    from pyarrow.parquet import read_table
    for split in ('train', 'validation', 'test'):
        for item in read_table(getattr(args, f'scenario_{split}')).to_pylist():
            if item['source'] == 'English':
                yield row(f'scenario-{split}', 'sms', 'en', int(item['label'] == 'smish'), item['text'], kind=item['label'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for source in PINS:
        parser.add_argument(f"--{source.replace('_', '-')}", type=Path, required=True)
    parser.add_argument('--ceas-holdout', type=Path, help='Historical spam research holdout. Never train on these rows.')
    args = parser.parse_args()
    if args.ceas_holdout and hashlib.sha256(args.ceas_holdout.read_bytes()).hexdigest() != CEAS_PIN:
        parser.error('CEAS holdout SHA-256 mismatch')
    for source, expected in PINS.items():
        if hashlib.sha256(getattr(args, source).read_bytes()).hexdigest() != expected:
            parser.error(f'{source} SHA-256 mismatch')
    csv.field_size_limit(20 * 1024 * 1024)
    for item in data(args):
        if item['key']:
            print(json.dumps(item, ensure_ascii=True))


if __name__ == '__main__':
    main()
