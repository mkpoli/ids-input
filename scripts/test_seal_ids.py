"""Tests for scripts/build_seal_ids.py."""
from __future__ import annotations

import sqlite3
import tempfile
import unittest
from pathlib import Path

import build_seal_ids as mod


class TestBuildSealIds(unittest.TestCase):
    def test_radical_disambiguation_and_strict_seal_leaves(self) -> None:
        assoc_doc = {
            "components": {
                "u:3D000": {"id": "u:3D000", "kind": "character", "char": "\U0003d000", "han": [{"han": "一", "tier": "source"}]},
                "u:3D068": {"id": "u:3D068", "kind": "character", "char": "\U0003d068", "han": [{"han": "王", "tier": "source"}]},
                "u:3D06D": {
                    "id": "u:3D06D",
                    "kind": "character",
                    "char": "\U0003d06d",
                    "han": [{"han": "王", "tier": "source"}, {"han": "玉", "tier": "editorial"}],
                },
                "u:3D099": {
                    "id": "u:3D099",
                    "kind": "character",
                    "char": "\U0003d099",
                    "radicals": ["6.3D06D"],
                    "han": [{"han": "珷", "tier": "source"}],
                },
                "u:3D32A": {"id": "u:3D32A", "kind": "character", "char": "\U0003d32a", "han": [{"han": "武", "tier": "source"}]},
                "u:3D374": {
                    "id": "u:3D374",
                    "kind": "character",
                    "char": "\U0003d374",
                    "han": [{"han": "𠙵", "tier": "source"}, {"han": "口", "tier": "editorial"}],
                },
                "u:3D012": {"id": "u:3D012", "kind": "character", "char": "\U0003d012", "han": [{"han": "示", "tier": "source"}]},
                "u:3F912": {"id": "u:3F912", "kind": "character", "char": "\U0003f912", "han": [{"han": "田", "tier": "source"}]},
                "seal:3-3D012-left-cluster-0": {"id": "seal:3-3D012-left-cluster-0", "kind": "template", "radical": "u:3D012"},
            }
        }
        modern_ids = {
            "畐": ["⿱𠮛田"],
            "𠮛": ["⿱一口"],
        }
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "sealie_parts.sqlite"
            con = sqlite3.connect(str(db))
            con.execute(
                """CREATE TABLE cuts (
                    cp TEXT, modern TEXT, ids TEXT, part TEXT, raw_part TEXT,
                    seal_component TEXT, path TEXT, tier TEXT, proto_sim REAL
                )"""
            )
            con.executemany(
                "INSERT INTO cuts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [
                    # 3D099 (radical 6.3D06D = 玉): should pick u:3D06D (玉) over u:3D068 (王)
                    ("3D099", "珷", "⿰𤣩武", "玉", "𤣩", "u:3D068", "0", "derived", 0.88),
                    ("3D099", "珷", "⿰𤣩武", "武", "武", "u:3D32A", "1", "derived", 0.91),
                    # 3D01E (福): recursive expansion down to 一, 口 (bridged via 𠙵), 田
                    ("3D01E", "福", "⿰礻畐", "示", "礻", "seal:3-3D012-left-cluster-0", "0", "editorial", 0.95),
                    ("3D01E", "福", "⿰礻畐", "畐", "畐", "u:7550", "1", "derived", 0.70),
                    ("3D01E", "福", "⿰礻畐", "𠮛", "𠮛", "u:20B9B", "1.0", "derived", 0.72),
                    ("3D01E", "福", "⿰礻畐", "田", "田", "u:3F912", "1.1", "derived", 0.85),
                    ("3D01E", "福", "⿰礻畐", "一", "一", "u:3D000", "1.0.0", "derived", 0.92),
                    ("3D01E", "福", "⿰礻畐", "口", "口", "u:53E3", "1.0.1", "derived", 0.81),
                    # Non-seal stroke leaf u:31D3 must be rejected (not mistaken for u:3D...)
                    ("3D012", "示", "⿱二小", "二", "二", "u:3F851", "0", "derived", 0.90),
                    ("3D012", "示", "⿱二小", "㇒", "㇒", "u:31D3", "1", "derived", 0.80),
                ],
            )
            con.commit()
            con.close()

            rows = mod.build_seal_ids_rows(assoc_doc, modern_ids, db)
            by_ch = {r[0]: r for r in rows}

            # 3D012 rejected because u:31D3 is not Small Seal
            self.assertNotIn("\U0003d012", by_ch)
            # 3D099 disambiguated to 玉 (u:3D06D) instead of 王 (u:3D068)
            self.assertEqual(by_ch["\U0003d099"][1], "⿰\U0003d06d\U0003d32a")
            self.assertEqual(by_ch["\U0003d099"][4], 0.88)
            # 3D01E recursively resolved with all Small Seal leaves
            self.assertEqual(by_ch["\U0003d01e"][1], "⿰\U0003d012⿱⿱\U0003d000\U0003d374\U0003f912")
            self.assertEqual(by_ch["\U0003d01e"][2], "derived")
            self.assertEqual(by_ch["\U0003d01e"][4], 0.81)


if __name__ == "__main__":
    unittest.main()
