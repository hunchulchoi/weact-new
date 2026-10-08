"""Authenticate to the user-selected stage without exposing credentials."""
import os
import pathlib
import re
import subprocess
import tempfile
import unittest


class StageDatabase:
    def __init__(self, root):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            raise unittest.SkipTest('Stage writes require WEACT_STAGE_TEST_ALLOW=1')
        source = pathlib.Path(root) / '.env'
        self.values = {}
        for line in source.read_text().splitlines():
            match = re.match(r'^([A-Z][A-Z0-9_]*)\s*=\s*(.*)$', line)
            if match:
                self.values[match[1]] = match[2].strip().strip('\"\'')
        if self.values.get('DB_HOST') != 'stage.devfor.link':
            raise RuntimeError('Stage database host mismatch')

    def query(self, sql):
        def quote(value):
            return '"' + value.replace('\\', '\\\\').replace('"', '\\"') + '"'
        config = '[client]\nprotocol=TCP\n'
        for option, key in [('host', 'DB_HOST'), ('port', 'DB_PORT'),
                            ('user', 'DB_USER'), ('password', 'DB_PASSWORD'), ('database', 'DB_NAME')]:
            config += option + '=' + quote(self.values[key]) + '\n'
        with tempfile.NamedTemporaryFile(mode='w', prefix='weact-stage-test-') as file:
            os.chmod(file.name, 0o600)
            file.write(config)
            file.flush()
            return subprocess.run(['mariadb', '--defaults-extra-file=' + file.name,
                                   '--connect-timeout=10', '--batch', '--skip-column-names',
                                   '--default-character-set=utf8mb4'],
                                  input="SET time_zone='+00:00';\n" + sql,
                                  text=True, capture_output=True, timeout=60)
