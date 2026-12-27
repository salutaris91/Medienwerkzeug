from pathlib import Path
import tempfile
import unittest

from gui.core.nfo_mutation import (
    NfoConflictError,
    assert_nfo_fingerprint,
    make_nfo_fingerprint,
    patch_nfo_fields,
)


class TestNfoMutation(unittest.TestCase):
    def test_fsk_patch_preserves_every_unrelated_byte(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            nfo_path = Path(tmpdir) / "movie.nfo"
            original = (
                b'\xef\xbb\xbf<?xml version="1.0" encoding="UTF-8"?>\n'
                b'<!-- behalten -->\n<movie>\n  <title>M\xc3\xa4nner &amp; B\xc3\xa4ume</title>\n'
                b'  <custom foo="bar">Wert</custom>\n</movie>\n<!-- danach -->'
            )
            nfo_path.write_bytes(original)

            ok, message = patch_nfo_fields(str(nfo_path), {"fsk": "12"})

            self.assertTrue(ok, message)
            expected = original.replace(b"</movie>", b"  <mpaa>FSK 12</mpaa>\n</movie>")
            self.assertEqual(nfo_path.read_bytes(), expected)

    def test_patch_changes_only_selected_fields_and_preserves_existing_values(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            nfo_path = Path(tmpdir) / "tvshow.nfo"
            nfo_path.write_text(
                "<tvshow>\n  <title>Alt</title>\n  <plot>Bestehend</plot>\n"
                "  <year>2020</year>\n  <mpaa>FSK 6</mpaa>\n</tvshow>\n",
                encoding="utf-8",
            )

            ok, message = patch_nfo_fields(str(nfo_path), {"plot": "Neu", "fsk": ""})

            self.assertTrue(ok, message)
            content = nfo_path.read_text(encoding="utf-8")
            self.assertIn("<title>Alt</title>", content)
            self.assertIn("<plot>Neu</plot>", content)
            self.assertIn("<year>2020</year>", content)
            self.assertIn("<mpaa>FSK 6</mpaa>", content)

    def test_patch_updates_genres_without_touching_other_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            nfo_path = Path(tmpdir) / "movie.nfo"
            nfo_path.write_text(
                "<movie>\n  <title>Film</title>\n  <genre>Drama</genre>\n"
                "  <genre>Alt</genre>\n  <studio>Studio</studio>\n</movie>\n",
                encoding="utf-8",
            )

            ok, message = patch_nfo_fields(str(nfo_path), {"genres": ["Drama", "Komödie"]})

            self.assertTrue(ok, message)
            content = nfo_path.read_text(encoding="utf-8")
            self.assertEqual(content.count("<genre>"), 2)
            self.assertIn("<genre>Komödie</genre>", content)
            self.assertIn("<studio>Studio</studio>", content)

    def test_patch_preserves_declared_single_byte_encoding(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            nfo_path = Path(tmpdir) / "movie.nfo"
            original = (
                '<?xml version="1.0" encoding="ISO-8859-1"?>\n'
                '<movie>\n  <title>Alt</title>\n  <plot>Gr\xfc\xdfe</plot>\n</movie>\n'
            ).encode("latin-1")
            nfo_path.write_bytes(original)

            ok, message = patch_nfo_fields(str(nfo_path), {"title": "K\xf6nig"})

            self.assertTrue(ok, message)
            updated = nfo_path.read_bytes()
            self.assertIn(b'encoding="ISO-8859-1"', updated)
            self.assertIn(b"<title>K\xf6nig</title>", updated)
            self.assertIn(b"<plot>Gr\xfc\xdfe</plot>", updated)

    def test_fingerprint_detects_modified_and_new_files(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            nfo_path = Path(tmpdir) / "tvshow.nfo"
            nfo_path.write_text("<tvshow><title>A</title></tvshow>", encoding="utf-8")
            fingerprint = make_nfo_fingerprint(str(nfo_path))

            nfo_path.write_text("<tvshow><title>B</title></tvshow>", encoding="utf-8")
            with self.assertRaises(NfoConflictError):
                assert_nfo_fingerprint(str(nfo_path), fingerprint)

            missing_path = Path(tmpdir) / "missing.nfo"
            assert_nfo_fingerprint(str(missing_path), None)
            missing_path.write_text("<movie></movie>", encoding="utf-8")
            with self.assertRaises(NfoConflictError):
                assert_nfo_fingerprint(str(missing_path), None)
