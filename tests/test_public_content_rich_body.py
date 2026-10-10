"""Read-only public rich-content behavior, pinned PHP/network-none and actual Next JSON parity."""
import json
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


def native(*args):
    return subprocess.run(
        ["docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
         "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
         "tests/php/public-content-rich-body.php", *args],
        capture_output=True, text=True, timeout=90)


class PublicContentRichBodyTests(unittest.TestCase):
    def test_actual_native_parser_and_public_receipt(self):
        result = native()
        self.assertEqual(result.returncode, 0, "Public rich-content native contract failed")
        self.assertRegex(result.stdout, r"Public content rich body \d+ assertions passed")

    def test_actual_php_document_satisfies_current_next_strict_json_contract(self):
        result = native("--parity")
        self.assertEqual(result.returncode, 0, "Native synthetic rich-content parity fixtures failed")
        fixtures = json.loads(result.stdout)
        self.assertIsInstance(fixtures, list)
        program = """
        import {registerHooks} from 'node:module';
        import {pathToFileURL} from 'node:url';
        const bodyURL=pathToFileURL(process.cwd()+'/apps/cms/src/lib/public-rich-body.ts');
        const linkURL=new URL('./public-rich-link.ts',bodyURL);
        // Mirror the two known bundler imports; unexpected/missing modules still fail.
        registerHooks({resolve(specifier,context,nextResolve){
          if(context.parentURL===bodyURL.href && specifier==='./public-rich-link')
            return nextResolve(linkURL.href,context);
          if(context.parentURL===linkURL.href && specifier==='./link-card')
            return nextResolve(new URL('./link-card.ts',bodyURL).href,context);
          return nextResolve(specifier,context);
        }});
        const {publicRichBodyValue}=await import(bodyURL.href);
        let input=''; for await (const chunk of process.stdin) input+=chunk;
        const fixtures=JSON.parse(input);
        for(const fixture of fixtures){
          const projection=publicRichBodyValue(fixture.document);
          if(JSON.stringify(projection.document)!==JSON.stringify(fixture.document)
             || projection.omittedMedia!==0 || projection.omittedLinks!==0)
            throw new Error('Native public JSON parity failed');
        }
        console.log('Native to Next strict rich JSON '+fixtures.length+' fixtures passed');
        """
        check = subprocess.run(
            ["node", "--experimental-strip-types", "--input-type=module", "-e", program],
            input=result.stdout, cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(check.returncode, 0, "Native to Next rich JSON parity failed")
        self.assertRegex(check.stdout, r"Native to Next strict rich JSON \d+ fixtures passed")
