#!/usr/bin/env python3
"""Offline tests for the Garmin sync helpers."""

import contextlib
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "sync"))

import garmin_sync as gs  # noqa: E402

FIT = bytes(8) + b".FIT" + bytes(20)
TMP_ROOT = ROOT / "env" / "tmp"
TMP_ROOT.mkdir(parents=True, exist_ok=True)


def make_zip(entries):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    return buffer.getvalue()


class ExtractTests(unittest.TestCase):
    def test_raw_fit(self):
        content, extension = gs.extract_activity_content(FIT)
        self.assertEqual(content, FIT)
        self.assertEqual(extension, ".fit")

    def test_zip_prefers_fit(self):
        payload = make_zip({
            "notes.txt": "ignore me",
            "ride.gpx": b"<gpx></gpx>",
            "ride.fit": FIT,
        })
        content, extension = gs.extract_activity_content(payload)
        self.assertEqual(content, FIT)
        self.assertEqual(extension, ".fit")

    def test_tcx_and_gpx_payloads(self):
        tcx = b'<?xml version="1.0"?><TrainingCenterDatabase></TrainingCenterDatabase>'
        gpx = b'<?xml version="1.0"?><gpx version="1.1"></gpx>'
        self.assertEqual(gs.extract_activity_content(tcx)[1], ".tcx")
        self.assertEqual(gs.extract_activity_content(gpx)[1], ".gpx")

    def test_rejects_unknown_payload(self):
        with self.assertRaises(gs.GarminSyncError):
            gs.extract_activity_content(b"hello")
        with self.assertRaises(gs.GarminSyncError):
            gs.extract_activity_content(make_zip({"notes.txt": "nope"}))


class NamingTests(unittest.TestCase):
    def test_activity_filename_uses_activity_name(self):
        activity = {
            "activityId": 123456789,
            "activityName": "Morning Ride",
            "startTimeLocal": "2026-11-24 09:30:00",
            "activityType": {"typeKey": "cycling"},
        }
        self.assertEqual(
            gs.activity_filename(activity, "fit"),
            "2026-11-24_0930_morning_ride_123456789.fit",
        )
        self.assertEqual(
            gs.activity_filename(activity, "fit", name_mode="id"),
            "2026-11-24_0930_cycling_123456789.fit",
        )

        entry = {
            "id": "25129556958",
            "name": "Comfortably Numb",
            "sport": "indoor_cycling",
            "startTimeLocal": "2026-11-19 11:00:24",
        }
        self.assertEqual(
            gs.activity_filename(entry, "fit"),
            "2026-11-19_1100_comfortably_numb_25129556958.fit",
        )

        untitled = {
            "activityId": "42",
            "activityName": "Untitled",
            "activityType": {"typeKey": "cycling"},
            "startTimeLocal": "2026-01-02 03:04:05",
        }
        self.assertEqual(
            gs.activity_filename(untitled, "fit"),
            "2026-01-02_0304_cycling_42.fit",
        )
        self.assertEqual(
            gs.slugify("SMART - Takin' Care of Business - 90"),
            "smart_takin_care_of_business_90",
        )
        self.assertEqual(
            gs.slugify("Morning Ride / Commute"),
            "morning_ride_commute",
        )

    def test_sport_name_and_distance_helpers(self):
        activity = {
            "activityId": "1",
            "activityName": "Lunch Run",
            "activityType": {"typeKey": "running"},
            "distance": 10250.0,
            "duration": 3600,
        }
        self.assertEqual(gs.sport_of(activity), "running")
        self.assertEqual(gs.name_of(activity), "Lunch Run")
        self.assertEqual(gs.format_distance(activity["distance"]), "10.2 km")
        self.assertEqual(gs.format_duration(activity["duration"]), "1:00:00")
        self.assertEqual(gs.sport_of({}), "unknown")
        self.assertEqual(gs.name_of({}), "Untitled")


class RenameTests(unittest.TestCase):
    def test_rename_dry_run_and_apply_updates_index(self):
        with tempfile.TemporaryDirectory(dir=TMP_ROOT) as raw:
            out = Path(raw)
            old = out / "old.fit"
            old.write_bytes(b"data")
            index = {
                "updatedAt": None,
                "activities": {
                    "1": {
                        "id": "1",
                        "name": "Morning Ride",
                        "sport": "cycling",
                        "startTimeLocal": "2026-11-24 09:30:00",
                        "file": "old.fit",
                    },
                },
            }
            gs.save_index(out, index)

            with contextlib.redirect_stdout(io.StringIO()):
                counts = gs.rename_cached_files(out, index, dry_run=True)
            self.assertEqual(counts["renamed"], 1)
            self.assertTrue(old.exists())
            new = out / "2026-11-24_0930_morning_ride_1.fit"
            self.assertFalse(new.exists())

            with contextlib.redirect_stdout(io.StringIO()):
                counts = gs.rename_cached_files(out, index, dry_run=False)
            self.assertEqual(counts["renamed"], 1)
            self.assertFalse(old.exists())
            self.assertEqual(new.read_bytes(), b"data")
            loaded = gs.load_index(out)
            self.assertEqual(loaded["activities"]["1"]["file"], new.name)


class DateTests(unittest.TestCase):
    class Args:
        def __init__(self, **overrides):
            self.days = 30
            self.start = None
            self.end = None
            for key, value in overrides.items():
                setattr(self, key, value)

    def test_days_window(self):
        args = self.Args(days=7, end="2026-11-25")
        self.assertEqual(gs.resolve_dates(args), ("2026-11-19", "2026-11-25"))

    def test_explicit_window(self):
        args = self.Args(start="2026-11-01", end="2026-11-02")
        self.assertEqual(gs.resolve_dates(args), ("2026-11-01", "2026-11-02"))

    def test_invalid_window(self):
        with self.assertRaises(gs.GarminSyncError):
            gs.resolve_dates(self.Args(start="2026-11-03", end="2026-11-02"))
        with self.assertRaises(gs.GarminSyncError):
            gs.resolve_dates(self.Args(start="not-a-date"))

    def test_mixed_timezone_sort_keys(self):
        self.assertLess(
            gs.datetime_key("2026-11-24 08:00:00"),
            gs.datetime_key("2026-11-24T09:00:00Z"),
        )
        self.assertEqual(gs.datetime_key(None), float("-inf"))


class FetchActivitiesTests(unittest.TestCase):
    class Args:
        def __init__(self, limit):
            self.ids = None
            self.days = 30
            self.start = "2026-01-01"
            self.end = "2026-12-31"
            self.sport = None
            self.limit = limit

    class FakeClient:
        def get_activities_by_date(
            self, start, end, activitytype=None, sortorder=None,
        ):
            return [
                {
                    "activityId": str(index),
                    "startTimeLocal": f"2026-01-01 10:{index:02d}:00",
                    "activityType": {"typeKey": "cycling"},
                }
                for index in range(35)
            ]

    def test_limit_truncation_is_reported(self):
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            activities = gs.fetch_activities(self.FakeClient(), self.Args(30))
        self.assertEqual(len(activities), 30)
        self.assertIn("35 activities match", stderr.getvalue())
        self.assertIn("--limit 0", stderr.getvalue())

    def test_zero_limit_returns_all(self):
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            activities = gs.fetch_activities(self.FakeClient(), self.Args(0))
        self.assertEqual(len(activities), 35)
        self.assertEqual(stderr.getvalue(), "")


class ParserTests(unittest.TestCase):
    def test_login_email_and_cn_options(self):
        parser = gs.build_parser()
        args = parser.parse_args(["login", "--email", "rider@example.com", "--cn"])
        self.assertEqual(args.email, "rider@example.com")
        self.assertTrue(args.cn)
        self.assertEqual(args.command, "login")

        default_args = parser.parse_args(["login", "--email", "rider@example.com"])
        self.assertFalse(default_args.cn)


class TokenStoreTests(unittest.TestCase):
    def test_rejects_directory_tokenstore(self):
        with tempfile.TemporaryDirectory(dir=TMP_ROOT) as raw:
            with self.assertRaises(gs.GarminSyncError):
                gs.prepare_tokenstore(Path(raw))


class IndexTests(unittest.TestCase):
    def test_roundtrip(self):
        with tempfile.TemporaryDirectory(dir=TMP_ROOT) as raw:
            out = Path(raw)
            index = gs.load_index(out)
            self.assertEqual(index["activities"], {})
            index["activities"]["1"] = {"file": "a.fit"}
            gs.save_index(out, index)

            loaded = gs.load_index(out)
            self.assertEqual(loaded["activities"]["1"]["file"], "a.fit")
            self.assertTrue(loaded["updatedAt"])
            self.assertFalse((out / ".index.json.tmp").exists())

    def test_corrupt_index_is_reported(self):
        with tempfile.TemporaryDirectory(dir=TMP_ROOT) as raw:
            out = Path(raw)
            (out / "index.json").write_text("{not json", encoding="utf-8")
            with self.assertRaises(gs.GarminSyncError):
                gs.load_index(out)


if __name__ == "__main__":
    unittest.main()
