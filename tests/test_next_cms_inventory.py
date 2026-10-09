import pathlib
import subprocess
import unittest

class NextCmsInventoryTests(unittest.TestCase):
    def test_offline_inventory_census_and_guards(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        test_script = root / 'tests' / 'php' / 'next-cms-inventory.php'
        self.assertTrue(test_script.is_file(), 'PHP test script must exist')

        proc = subprocess.run(
            ['php', str(test_script)],
            capture_output=True,
            text=True
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn('ALL 16 OFFLINE UNIT TESTS PASSED SUCCESSFULLY!', proc.stdout)

if __name__ == '__main__':
    unittest.main()
