"""Imported paragraphs through actual native parser/KSES/save; no Stage writes."""
import unittest
from tests import test_domain
class ImportedParagraph(unittest.TestCase):
 def test_imported_paragraph(self):
  test_domain.DomainTests.run_php(self, 'next-cms-imported-paragraph.php', 'Next CMS imported paragraph')
