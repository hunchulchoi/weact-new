#!/usr/bin/env python3
"""Create opaque row/gallery guards from the private scoped pre-import backup."""
import argparse
import hashlib
import json
from pathlib import Path

def digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()

def prepare(path):
    raw=path.read_bytes()
    backup=json.loads(raw)
    if backup.get('scope')!='weact-new': raise ValueError('Foreign backup scope')
    tables=backup['tables']
    rows=[]
    for row in tables['animals']:
        gallery=[x for x in tables['animal_media'] if x['animal_id']==row['id']]
        gallery.sort(key=lambda x:(int(x['position']),int(x['asset_id'])))
        rows.append({'public_id':row['public_id'],'row_sha256':digest(row),'gallery_sha256':digest(gallery)})
    return {'backup_sha256':hashlib.sha256(raw).hexdigest(),'animals':rows,
            'contents':[{'public_id':row['public_id'],'row_sha256':digest(row)} for row in tables.get('contents',[])]}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--backup',type=Path,default=Path('artifacts/collection-backup-before.json'))
    parser.add_argument('--output',type=Path,default=Path('artifacts/collection-fixture-baseline.json'))
    args=parser.parse_args()
    args.output.write_text(json.dumps(prepare(args.backup),ensure_ascii=False,indent=2)+'\n')
