"""Unrelated application edits must not invalidate the pinned vendor layer."""
import pathlib,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class RelevanssiBuildCacheTests(unittest.TestCase):
 def test_vendor_install_has_only_the_pinned_installer_as_source_dependency(self):
  dockerfile=(ROOT/'Dockerfile').read_text()
  install=dockerfile.index('RUN curl -fsS')
  before=dockerfile[:install]
  copies=[line for line in before.splitlines()if line.startswith('COPY ')]
  self.assertEqual(copies,['COPY scripts/dev/install-relevanssi.php /workspace/scripts/dev/install-relevanssi.php'])
  for line in ['COPY wp-content/plugins/weact-core /opt/weact/plugins/weact-core','COPY wp-content/themes/weact /opt/weact/themes/weact','COPY scripts /workspace/scripts','COPY docker/php/uploads.ini /usr/local/etc/php/conf.d/weact-uploads.ini']:
   self.assertGreater(dockerfile.index(line),install)
  self.assertIn('44a042ee2c255fc5a1eb2a9793643147e528b4400e0b0949a58ef772f2eddff5',dockerfile)
  self.assertIn('php /workspace/scripts/dev/install-relevanssi.php /tmp/relevanssi.zip /opt/weact/plugins/relevanssi',dockerfile)
