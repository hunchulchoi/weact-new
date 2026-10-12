"""Record source paragraph boundaries without changing imported catalogue content."""
import argparse
import hashlib
import html
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

class Paragraphs(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines = []
        self.current = []
        self.hidden = 0
        self.images = []
    def flush(self):
        value = re.sub(r'\s+', ' ', ''.join(self.current)).strip()
        if value:
            self.lines.append(value)
        self.current = []
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1
        elif not self.hidden and tag == 'img':
            self.flush()
            src = dict(attrs).get('src')
            if src:
                self.images.append({'before': len(self.lines), 'sourceUrl': urljoin('https://weactkorea.org', src)})
        elif not self.hidden and tag in ('br', 'p', 'div', 'li', 'h1', 'h2', 'h3', 'blockquote'):
            self.flush()
    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.hidden = max(0, self.hidden - 1)
        elif not self.hidden and tag in ('p', 'div', 'li', 'h1', 'h2', 'h3', 'blockquote'):
            self.flush()
    def handle_data(self, data):
        if not self.hidden:
            self.current.append(data)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    records = {}
    for line in args.input.read_text().splitlines():
        source = json.loads(line)
        url, raw = source.get('source_url'), source.get('body_html')
        if not isinstance(url, str) or not url.startswith('https://weactkorea.org/base/board/') or not isinstance(raw, str):
            continue
        document = Paragraphs()
        document.feed(raw)
        document.flush()
        if not document.lines:
            continue
        text = ' '.join(document.lines)
        ends, offset = [], 0
        for paragraph in document.lines[:-1]:
            offset += len(paragraph)
            ends.append(offset)
            offset += 1
        records[url] = {'textSha256': hashlib.sha256(text.encode()).hexdigest(), 'breaks': ends, 'images': document.images}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(records, ensure_ascii=False, sort_keys=True, indent=2)+'\n')
    print(f'{len(records)} source paragraph layouts prepared')

if __name__ == '__main__':
    main()
