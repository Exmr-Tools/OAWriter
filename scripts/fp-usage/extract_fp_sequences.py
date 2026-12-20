#!/usr/bin/env python3
"""Read the form paragraphs and headings in office actions, in document order, from their bookmarks.

OACS wraps every inserted form paragraph in an FP_ bookmark ("FP_07_20_AIA") and every section
heading in a HEADING_ bookmark. This reads only word/document.xml of each .docx, lists those
bookmarks in order with the paragraph each starts in, and notes whether the bookmark still holds
text (an examiner may delete a paragraph's text and leave the bookmark behind).

    python3 -I scripts/fp-usage/extract_fp_sequences.py OUT.jsonl DIR [DIR ...]

The documents are untrusted input: they are only unzipped and scanned with regular expressions,
never opened by Word or executed. One JSON line per document:
    {"file": "CTNF/123_ABC.docx", "type": "CTNF", "items": [[para, "FP", "FP_07_20_AIA", has_text], ...]}
"""
import bisect
import json
import os
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor

BM_START = re.compile(r'<w:bookmarkStart\b[^>]*?w:id="(\d+)"[^>]*?w:name="((?:FP|HEADING)_[^"]*)"|<w:bookmarkStart\b[^>]*?w:name="((?:FP|HEADING)_[^"]*)"[^>]*?w:id="(\d+)"')
PARA = re.compile(r'<w:p[ >]')
TEXT = re.compile(r'<w:t(?:\s[^>]*)?>([^<]*)</w:t>')
MAX_XML = 40 * 1024 * 1024  # a document.xml larger than this is skipped (zip bomb guard)


def scan(path):
    try:
        with zipfile.ZipFile(path) as z:
            info = z.getinfo('word/document.xml')
            if info.file_size > MAX_XML:
                return {'error': 'too large'}
            xml = z.read(info).decode('utf-8', 'replace')
    except Exception as e:  # noqa: BLE001 - a broken file is reported, not fatal
        return {'error': type(e).__name__}
    # Paragraph index at each position: positions of every paragraph start.
    para_starts = [m.start() for m in PARA.finditer(xml)]
    items = []
    for m in BM_START.finditer(xml):
        bid = m.group(1) or m.group(4)
        name = m.group(2) or m.group(3)
        end = re.search(r'<w:bookmarkEnd\b[^>]*?w:id="%s"' % bid, xml[m.end():])
        body = xml[m.end(): m.end() + end.start()] if end else ''
        has_text = any(t.strip() for t in TEXT.findall(body))
        para = bisect.bisect_right(para_starts, m.start()) - 1
        items.append([para, 'FP' if name.startswith('FP_') else 'HEADING', name, has_text])
    return {'items': items}


def work(args):
    root, rel = args
    out = scan(os.path.join(root, rel))
    out['file'] = rel
    out['type'] = rel.split(os.sep)[0]
    return out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    out_path, dirs = sys.argv[1], sys.argv[2:]
    jobs, seen = [], set()
    for root in dirs:
        for dirpath, _, files in os.walk(root):
            for f in files:
                if f.lower().endswith('.docx') and not f.startswith('~$'):
                    if f in seen:  # the same document downloaded into both folders
                        continue
                    seen.add(f)
                    jobs.append((root, os.path.relpath(os.path.join(dirpath, f), root)))
    n_err = 0
    with open(out_path, 'w') as out, ProcessPoolExecutor() as pool:
        for i, r in enumerate(pool.map(work, jobs, chunksize=32)):
            n_err += 'error' in r
            out.write(json.dumps(r) + '\n')
            if (i + 1) % 2000 == 0:
                print(f'{i + 1}/{len(jobs)}', file=sys.stderr)
    print(f'{len(jobs)} documents, {n_err} unreadable → {out_path}', file=sys.stderr)


if __name__ == '__main__':
    main()
