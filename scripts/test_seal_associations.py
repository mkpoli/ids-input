"""Tests for scripts/build_seal_associations.py."""
from __future__ import annotations

import gzip
import sqlite3
import tempfile
import unittest
from pathlib import Path

import build_seal_associations as mod


class TestBuildSealAssociations(unittest.TestCase):
    def test_tiers_bridging_and_many_to_many(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            seal_src = root / "seal-sources.txt.gz"
            seal_src.write_bytes(
                gzip.compress(
                    "\n".join(
                        [
                            "# test",
                            "U+3D374\tkSEAL_MCJK\t20675",  # 𠙵
                            "U+3D374\tkSEAL_Rad\t022.3D374",
                            "U+3EF5E\tkSEAL_MCJK\t6C34",  # 水
                            "U+3EF5E\tkSEAL_Rad\t410.3EF5E",
                            "U+3E37E\tkSEAL_MCJK\t6708",  # 月
                            "U+3DBC8\tkSEAL_MCJK\t2054E",  # 𠕎 (肉)
                        ]
                    ).encode("utf-8")
                )
            )
            comp_forms = root / "component-forms.tsv"
            comp_forms.write_text(
                "form\tchar\tsource\tdetail\n氵\t水\tcjkvi-variants\tradical-variant left\n",
                encoding="utf-8",
            )
            gf = root / "grapheme-families.tsv"
            gf.write_text(
                "\n".join(
                    [
                        "head\ta\tb\trelation\tsource\trole\tdetail",
                        "U+53E3\t𠙵\t口\treduction\tmj-shrink-map\tmerge\ttest",
                        "U+53E3\t𠙵\t𽍴\tsmall-seal\tunicode-ucd\tseal\t𽍴→𠙵",
                        "U+8089\t𠕎\t肉\treduction\tmj-shrink-map\tmerge\ttest",
                        "U+8089\t𠕎\t𽯈\tsmall-seal\tunicode-ucd\tseal\t𽯈→𠕎",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            hd = root / "han-decompose"
            (hd / "export").mkdir(parents=True)
            (hd / "export" / "components.tsv").write_text(
                "\n".join(
                    [
                        "# format=han-decompose/components-tsv@2.0",
                        "component\tkind\ttext\trelation\ttarget\tbasis\ttier",
                        "seal:135-3DBC8-left-cluster-1\tseal\t&seal:135-3DBC8-left-cluster-1;\tcorresponds\tu:8089\tsealie-shared-template\teditorial",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            db = hd / "sealie_parts.sqlite"
            con = sqlite3.connect(str(db))
            con.execute(
                """CREATE TABLE cuts (
                    seal_component TEXT, part TEXT, raw_part TEXT, tier TEXT, cp TEXT, slot TEXT
                )"""
            )
            con.executemany(
                "INSERT INTO cuts VALUES (?, ?, ?, ?, ?, ?)",
                [
                    ("u:3EF5E", "水", "氵", "derived", "3EF60", "L"),
                    ("seal:135-3DBC8-left-cluster-1", "肉", "月", "editorial", "3DBCA", "L"),
                ],
            )
            con.commit()
            con.close()

            doc = mod.build_associations(seal_src, comp_forms, gf, hd)
            self.assertEqual(doc["format"], 1)
            self.assertEqual(doc["stats"]["sealCharacters"], 4)
            self.assertEqual(doc["stats"]["sealTemplates"], 1)

            # Mouth: source kSEAL_MCJK (𠙵) + editorial grapheme-family bridge (口)
            mouth = doc["components"]["u:3D374"]
            self.assertTrue(mouth["radicalHead"])
            by_han = {r["han"]: r for r in mouth["han"]}
            self.assertEqual(by_han["𠙵"]["tier"], "source")
            self.assertEqual(by_han["口"]["tier"], "editorial")
            self.assertEqual(by_han["口"]["via"], "𠙵")

            # Water: source 水 + editorial component-form 氵, both carrying cut counts
            water = {r["han"]: r for r in doc["components"]["u:3EF5E"]["han"]}
            self.assertEqual(water["水"]["tier"], "source")
            self.assertEqual(water["水"]["count"], 1)
            self.assertEqual(water["氵"]["tier"], "editorial")
            self.assertEqual(water["氵"]["basis"], "component-form")

            # Flesh template: editorial for 肉 (from components.tsv), derived for 月 (from sqlite cut)
            flesh_tpl = doc["components"]["seal:135-3DBC8-left-cluster-1"]
            self.assertEqual(flesh_tpl["radical"], "u:3DBC8")
            self.assertEqual(flesh_tpl["slot"], "L")
            tpl_han = {r["han"]: r for r in flesh_tpl["han"]}
            self.assertEqual(tpl_han["肉"]["tier"], "editorial")
            self.assertEqual(tpl_han["月"]["tier"], "derived")
            self.assertEqual(tpl_han["月"]["basis"], "sealie-cut")


if __name__ == "__main__":
    unittest.main()
