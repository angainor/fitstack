#!/usr/bin/env python3
"""CLI companion that downloads Garmin Connect activities for the Overlay app.

Uses the unofficial garminconnect package (installed in env/ by setup_env.sh).
The web app itself never talks to Garmin; this script writes original activity
files into data/activities/, which you then load with the app's "Load folder"
button.

    ./sync/garmin_sync.py login
    ./sync/garmin_sync.py list --days 30 --sport cycling
    ./sync/garmin_sync.py download --days 30 --sport cycling
    ./sync/garmin_sync.py status
"""

from __future__ import annotations

import argparse
import getpass
import io
import json
import logging
import os
import re
import sys
import time
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "data" / "activities"
DEFAULT_TOKENSTORE = Path(
    os.environ.get("GARMIN_TOKENSTORE") or (ROOT / "env" / "garmin_tokens.json")
)

LOG = logging.getLogger("garmin_sync")
SUPPORTED_SUFFIXES = {".fit", ".tcx", ".gpx", ".zip"}


class GarminSyncError(RuntimeError):
    """User-facing failure."""


# ------------------------------------------------------------------ formatting

def format_duration(seconds) -> str:
    if seconds is None:
        return "—"
    try:
        total = max(0, int(round(float(seconds))))
    except (TypeError, ValueError):
        return "—"
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def format_distance(meters) -> str:
    if meters is None:
        return "—"
    try:
        return f"{float(meters) / 1000:.1f} km"
    except (TypeError, ValueError):
        return "—"


def parse_datetime(value) -> datetime | None:
    if not value:
        return None
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        for pattern in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                return datetime.strptime(text, pattern)
            except ValueError:
                continue
    return None


def datetime_key(value) -> float:
    parsed = parse_datetime(value)
    if parsed is None:
        return float("-inf")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


# ------------------------------------------------------------------- activities

def sport_of(activity: dict) -> str:
    for key in ("activityType", "sportType"):
        value = activity.get(key)
        if isinstance(value, dict) and value.get("typeKey"):
            return str(value["typeKey"])
    value = activity.get("sport")
    if isinstance(value, str) and value:
        return value
    return "unknown"


def name_of(activity: dict) -> str:
    return str(activity.get("activityName") or activity.get("name") or "Untitled")


def id_of(activity: dict) -> str:
    value = activity.get("activityId")
    if value is None:
        value = activity.get("id")
    if value is None:
        raise GarminSyncError("Activity has no activityId")
    return str(value)


def distance_of(activity: dict):
    value = activity.get("distance")
    return float(value) if isinstance(value, (int, float)) else None


def duration_of(activity: dict):
    for key in ("duration", "elapsedDuration", "movingDuration"):
        value = activity.get(key)
        if isinstance(value, (int, float)):
            return float(value)
    return None


def slugify(value, max_length: int = 32) -> str:
    text = re.sub(r"[^\w]+", "_", str(value), flags=re.UNICODE)
    text = re.sub(r"_+", "_", text).strip("_").lower()
    return text[:max_length].strip("_") or "activity"


def activity_filename(
    activity: dict,
    extension: str,
    *,
    name_mode: str = "name",
) -> str:
    if name_mode not in ("name", "id"):
        raise GarminSyncError(f"Unknown filename mode: {name_mode}")
    extension = (extension or ".fit").lower()
    if not extension.startswith("."):
        extension = f".{extension}"

    stamp = "unknown-date"
    parsed = parse_datetime(activity.get("startTimeLocal") or activity.get("startTimeGMT"))
    if parsed is not None:
        stamp = parsed.strftime("%Y-%m-%d_%H%M")

    identifier = slugify(id_of(activity))
    if name_mode == "name":
        display = name_of(activity).strip()
        if display and display.lower() not in {"untitled", "unknown", "activity"}:
            label = slugify(display, max_length=60)
            if label != "activity":
                return f"{stamp}_{label}_{identifier}{extension}"
    return f"{stamp}_{slugify(sport_of(activity))}_{identifier}{extension}"


# ----------------------------------------------------------------------- dates

def resolve_dates(args) -> tuple[str, str]:
    try:
        end = date.fromisoformat(args.end) if args.end else date.today()
        if args.start:
            start = date.fromisoformat(args.start)
        else:
            start = end - timedelta(days=max(1, args.days) - 1)
    except ValueError as exc:
        raise GarminSyncError(f"Invalid date: {exc}") from exc
    if start > end:
        raise GarminSyncError("--start must be on or before --end")
    return start.isoformat(), end.isoformat()


# ----------------------------------------------------------------------- index

def index_path(out: Path) -> Path:
    return out / "index.json"


def load_index(out: Path) -> dict:
    path = index_path(out)
    if not path.exists():
        return {"updatedAt": None, "activities": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise GarminSyncError(f"Could not read {path}: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("activities"), dict):
        raise GarminSyncError(f"{path} has an unexpected structure")
    return data


def save_index(out: Path, index: dict) -> None:
    out.mkdir(parents=True, exist_ok=True)
    index["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path = index_path(out)
    temporary = out / ".index.json.tmp"
    temporary.write_text(
        json.dumps(index, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    temporary.replace(path)


def rename_cached_files(
    out: Path,
    index: dict,
    *,
    dry_run: bool = False,
    filename_mode: str = "name",
) -> dict:
    entries = index.get("activities", {})
    counts = {"renamed": 0, "unchanged": 0, "missing": 0, "collisions": 0}

    for activity_id, entry in entries.items():
        if not isinstance(entry, dict):
            continue
        entry.setdefault("id", str(activity_id))
        old_name = entry.get("file")
        if not old_name:
            counts["missing"] += 1
            print(f"missing file entry: activity {activity_id}", file=sys.stderr)
            continue
        old_path = out / str(old_name)
        if not old_path.is_file():
            counts["missing"] += 1
            print(f"missing: {old_name}", file=sys.stderr)
            continue

        new_name = activity_filename(
            entry,
            old_path.suffix or ".fit",
            name_mode=filename_mode,
        )
        if new_name == old_name:
            counts["unchanged"] += 1
            continue
        new_path = out / new_name
        if new_path.exists():
            counts["collisions"] += 1
            print(
                f"collision: {new_name} already exists; skipped {old_name}",
                file=sys.stderr,
            )
            continue

        print(f"{'would rename' if dry_run else 'renamed'} {old_name} -> {new_name}")
        if not dry_run:
            old_path.replace(new_path)
            entry["file"] = new_name
            save_index(out, index)
        counts["renamed"] += 1

    return counts


# ------------------------------------------------------------------- downloads

def extract_activity_content(payload: bytes) -> tuple[bytes, str]:
    """Return (file bytes, extension) from an original Garmin download."""
    if payload[:4] == b"PK\x03\x04":
        try:
            with zipfile.ZipFile(io.BytesIO(payload)) as archive:
                names = [
                    name for name in archive.namelist()
                    if name.lower().endswith((".fit", ".tcx", ".gpx"))
                ]
                if not names:
                    raise GarminSyncError("Downloaded ZIP contains no activity file")
                names.sort(key=lambda name: (
                    not name.lower().endswith(".fit"),
                    not name.lower().endswith(".tcx"),
                    name,
                ))
                chosen = names[0]
                return archive.read(chosen), Path(chosen).suffix.lower()
        except zipfile.BadZipFile as exc:
            raise GarminSyncError("Downloaded archive is not a valid ZIP") from exc

    if len(payload) > 12 and payload[8:12] == b".FIT":
        return payload, ".fit"

    text = payload.lstrip()[:512].decode("utf-8", errors="ignore").lower()
    if "trainingcenterdatabase" in text:
        return payload, ".tcx"
    if "<gpx" in text:
        return payload, ".gpx"
    raise GarminSyncError("Unrecognised download (expected FIT, TCX, GPX or ZIP)")


# ----------------------------------------------------------------------- garmin

def _load_garmin_module():
    try:
        import garminconnect
    except ImportError as exc:
        raise GarminSyncError(
            "garminconnect is not installed. Run sync/setup_env.sh first."
        ) from exc
    return garminconnect


def _prompt_text(prompt: str) -> str:
    try:
        return input(prompt).strip()
    except EOFError as exc:
        raise GarminSyncError(
            "Interactive login required. Run `sync/garmin_sync.py login` in a terminal."
        ) from exc


def _prompt_password() -> str:
    try:
        return getpass.getpass("Garmin password: ")
    except EOFError as exc:
        raise GarminSyncError(
            "Interactive login required. Run `sync/garmin_sync.py login` in a terminal."
        ) from exc


def prepare_tokenstore(path: Path) -> Path:
    path = path.expanduser()
    if path.is_symlink():
        raise GarminSyncError(f"Refusing to use a symlinked token store: {path}")
    if path.exists() and path.is_dir():
        raise GarminSyncError(
            f"Token store path is a directory: {path} (expected a JSON file)"
        )
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        path.parent.chmod(0o700)
    except OSError:
        pass
    return path


def get_garmin(args):
    module = _load_garmin_module()
    tokenstore = prepare_tokenstore(Path(args.tokenstore))
    prompt_mfa = lambda: _prompt_text("Garmin MFA code: ")
    is_cn = bool(getattr(args, "cn", False))
    email_option = (getattr(args, "email", None) or "").strip()
    attempted_email = email_option or (os.environ.get("GARMIN_EMAIL") or "").strip()
    domain = "garmin.cn" if is_cn else "garmin.com"

    try:
        client = module.Garmin(prompt_mfa=prompt_mfa, is_cn=is_cn)
        try:
            client.login(str(tokenstore))
            return client
        except module.GarminConnectAuthenticationError:
            attempted_email = (
                email_option
                or os.environ.get("GARMIN_EMAIL")
                or _prompt_text("Garmin email: ")
            ).strip()
            if not attempted_email:
                raise GarminSyncError("A Garmin email address is required")
            print(
                f"Signing in as {attempted_email} ({domain}) ...",
                file=sys.stderr,
            )
            password = _prompt_password()
            if not password:
                raise GarminSyncError("A Garmin password is required")
            client = module.Garmin(
                attempted_email,
                password,
                prompt_mfa=prompt_mfa,
                is_cn=is_cn,
            )
            client.login(str(tokenstore))
            if tokenstore.is_file():
                try:
                    tokenstore.chmod(0o600)
                except OSError:
                    pass
            return client
    except module.GarminConnectTooManyRequestsError as exc:
        raise GarminSyncError(f"Garmin is rate-limiting logins: {exc}") from exc
    except module.GarminConnectConnectionError as exc:
        raise GarminSyncError(f"Could not reach Garmin Connect: {exc}") from exc
    except module.GarminConnectAuthenticationError as exc:
        who = f" for {attempted_email}" if attempted_email else ""
        if is_cn:
            hint = (
                "You are using the Garmin China server (garmin.cn). If these "
                "credentials normally work at https://connect.garmin.com, retry "
                "without --cn; --cn is only for accounts hosted on "
                "connect.garmin.cn."
            )
        else:
            hint = (
                "You are using the global server (garmin.com), which is correct "
                "for connect.garmin.com accounts. Check that the same credentials "
                "work there in a private browser window, that you are using the "
                "Garmin account email (not a username), and that the account is "
                "not social-login-only. Only add --cn if your account is hosted "
                "on connect.garmin.cn."
            )
        raise GarminSyncError(
            f"Garmin authentication failed{who}: {exc}\n{hint}"
        ) from exc


def fetch_activities(client, args) -> list[dict]:
    if getattr(args, "ids", None):
        activity_ids = [part.strip() for part in args.ids.split(",") if part.strip()]
        activities = []
        for activity_id in activity_ids:
            activity = client.get_activity(activity_id)
            if not isinstance(activity, dict):
                raise GarminSyncError(f"Activity {activity_id} was not found")
            activities.append(activity)
        return activities

    start, end = resolve_dates(args)
    sports = [
        part.strip().lower()
        for part in (args.sport or "").split(",")
        if part.strip()
    ]
    activitytype = sports[0] if len(sports) == 1 else None
    activities = client.get_activities_by_date(
        start, end, activitytype=activitytype, sortorder="desc",
    )
    if not isinstance(activities, list):
        raise GarminSyncError("Unexpected response from Garmin Connect")

    if sports:
        activities = [
            activity for activity in activities
            if any(
                sport == sport_of(activity).lower() or sport in sport_of(activity).lower()
                for sport in sports
            )
        ]

    activities.sort(
        key=lambda activity: datetime_key(
            activity.get("startTimeLocal") or activity.get("startTimeGMT")
        ),
        reverse=True,
    )
    if args.limit and args.limit > 0:
        matching = len(activities)
        if matching > args.limit:
            print(
                f"note: {matching} activities match; limiting to the newest "
                f"{args.limit}. Use --limit 0 to fetch all.",
                file=sys.stderr,
            )
        activities = activities[:args.limit]
    return activities


# ---------------------------------------------------------------------- commands

def cmd_login(args) -> None:
    domain = "garmin.cn" if getattr(args, "cn", False) else "garmin.com"
    print(f"Garmin server: {domain}", file=sys.stderr)
    get_garmin(args)
    tokenstore = prepare_tokenstore(Path(args.tokenstore))
    print(f"Logged in. Tokens cached at {tokenstore}")


def cmd_list(args) -> None:
    client = get_garmin(args)
    activities = fetch_activities(client, args)
    if args.json:
        print(json.dumps(activities, indent=2, ensure_ascii=False))
        return
    if not activities:
        print("No activities found.")
        return

    header = ("DATE", "SPORT", "DIST", "TIME", "NAME", "ID")
    rows = []
    for activity in activities:
        parsed = parse_datetime(
            activity.get("startTimeLocal") or activity.get("startTimeGMT")
        )
        rows.append((
            parsed.strftime("%Y-%m-%d") if parsed else "?",
            sport_of(activity),
            format_distance(distance_of(activity)),
            format_duration(duration_of(activity)),
            name_of(activity)[:40],
            id_of(activity),
        ))

    widths = [
        max(len(header[index]), *(len(str(row[index])) for row in rows))
        for index in range(len(header))
    ]
    print("  ".join(cell.ljust(widths[index]) for index, cell in enumerate(header)))
    for row in rows:
        print("  ".join(str(cell).ljust(widths[index]) for index, cell in enumerate(row)))


def cmd_show(args) -> None:
    client = get_garmin(args)
    activity = client.get_activity(str(args.activity_id))
    if not isinstance(activity, dict):
        raise GarminSyncError(f"Activity {args.activity_id} was not found")
    if args.json:
        print(json.dumps(activity, indent=2, ensure_ascii=False))
        return

    parsed = parse_datetime(
        activity.get("startTimeLocal") or activity.get("startTimeGMT")
    )
    fields = [
        ("ID", id_of(activity)),
        ("Name", name_of(activity)),
        ("Sport", sport_of(activity)),
        ("Start", parsed.strftime("%Y-%m-%d %H:%M") if parsed else "—"),
        ("Distance", format_distance(distance_of(activity))),
        ("Duration", format_duration(duration_of(activity))),
    ]
    for key, label in (
        ("calories", "Calories"),
        ("averageHR", "Avg HR"),
        ("maxHR", "Max HR"),
        ("averagePower", "Avg power"),
    ):
        value = activity.get(key)
        if value is not None:
            fields.append((label, str(value)))
    width = max(len(label) for label, _ in fields)
    for label, value in fields:
        print(f"{label:<{width}}  {value}")


def cmd_rename(args) -> None:
    out = Path(args.out).expanduser()
    if not out.exists():
        raise GarminSyncError(f"Output directory does not exist: {out}")
    index = load_index(out)
    counts = rename_cached_files(
        out,
        index,
        dry_run=args.dry_run,
        filename_mode=args.filename_mode,
    )
    verb = "to rename" if args.dry_run else "renamed"
    print(
        f"Done: {counts['renamed']} {verb}, {counts['unchanged']} unchanged, "
        f"{counts['missing']} missing, {counts['collisions']} collisions."
    )


def cmd_download(args) -> None:
    client = get_garmin(args)
    activities = fetch_activities(client, args)
    if not activities:
        print("No activities found.")
        return

    out = Path(args.out).expanduser()
    out.mkdir(parents=True, exist_ok=True)
    index = load_index(out)
    entries = index["activities"]
    downloaded = skipped = failed = 0

    for position, activity in enumerate(activities, 1):
        activity_id = id_of(activity)
        label = f"{name_of(activity)} [{activity_id}]"
        existing = entries.get(activity_id)
        existing_file = existing.get("file") if isinstance(existing, dict) else None

        if not args.force and existing_file and (out / existing_file).is_file():
            skipped += 1
            print(f"[{position}/{len(activities)}] skip  {label}")
            continue

        if args.dry_run:
            print(f"[{position}/{len(activities)}] would download  {label}")
            continue

        try:
            payload = client.download_activity(
                activity_id,
                dl_fmt=client.ActivityDownloadFormat.ORIGINAL,
            )
            content, extension = extract_activity_content(payload)
            filename = activity_filename(
                activity, extension, name_mode=args.filename_mode,
            )
            destination = out / filename
            temporary = destination.with_name(destination.name + ".part")
            temporary.write_bytes(content)
            temporary.replace(destination)

            entries[activity_id] = {
                "id": activity_id,
                "name": name_of(activity),
                "startTimeLocal": activity.get("startTimeLocal"),
                "sport": sport_of(activity),
                "distance": distance_of(activity),
                "duration": duration_of(activity),
                "file": filename,
                "downloadedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            save_index(out, index)
            downloaded += 1
            print(f"[{position}/{len(activities)}] saved {filename}  ({label})")
        except Exception as exc:  # keep going when one activity fails
            failed += 1
            print(
                f"[{position}/{len(activities)}] FAIL  {label}: {exc}",
                file=sys.stderr,
            )

        if args.delay > 0 and position < len(activities):
            time.sleep(args.delay)

    print(f"Done: {downloaded} downloaded, {skipped} skipped, {failed} failed.")
    if failed:
        raise GarminSyncError(f"{failed} activity download(s) failed")


def cmd_status(args) -> None:
    out = Path(args.out).expanduser()
    index = load_index(out) if out.exists() else {"updatedAt": None, "activities": {}}
    entries = index.get("activities", {})

    files = []
    if out.exists():
        files = [
            path for path in out.iterdir()
            if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES
        ]
    total_bytes = sum(path.stat().st_size for path in files)
    counts = {}
    for path in files:
        counts[path.suffix.lower()] = counts.get(path.suffix.lower(), 0) + 1
    missing = [
        entry for entry in entries.values()
        if not (out / str(entry.get("file", ""))).is_file()
    ]

    breakdown = ", ".join(
        f"{counts.get(suffix, 0)} {suffix.lstrip('.').upper()}"
        for suffix in (".fit", ".tcx", ".gpx", ".zip")
    )
    print(f"Output: {out}")
    print(f"Files:  {len(files)} ({total_bytes / 1024 / 1024:.1f} MB) - {breakdown}")
    print(f"Index:  {len(entries)} activities, {len(missing)} missing file(s)")
    print(f"Synced: {index.get('updatedAt') or 'never'}")

    if args.files and files:
        print()
        for path in sorted(files, key=lambda item: item.name, reverse=True):
            print(f"{path.name}  {path.stat().st_size / 1024:.0f} KB")


# ------------------------------------------------------------------------- CLI

def add_common_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--tokenstore",
        default=str(DEFAULT_TOKENSTORE),
        help="token file (default: env/garmin_tokens.json)",
    )
    parser.add_argument(
        "--out",
        default=str(DEFAULT_OUT),
        help="activity output directory (default: data/activities)",
    )
    parser.add_argument("--verbose", action="store_true", help="debug logging")
    parser.add_argument(
        "--email",
        help="Garmin account email (otherwise GARMIN_EMAIL or a prompt)",
    )
    parser.add_argument(
        "--cn",
        action="store_true",
        help="use Garmin China (garmin.cn) SSO; omit for connect.garmin.com accounts",
    )


def add_date_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--days", type=int, default=30, help="look back N days (default 30)")
    parser.add_argument("--start", help="start date (YYYY-MM-DD)")
    parser.add_argument("--end", help="end date (YYYY-MM-DD)")
    parser.add_argument("--sport", help="sport type key(s), comma-separated (e.g. cycling)")
    parser.add_argument(
        "--limit",
        type=int,
        default=30,
        help="max activities (default 30; 0 = all)",
    )


def add_filename_mode_argument(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--filename-mode",
        choices=("name", "id"),
        default="name",
        help="name = date_activity-name_id (default); id = date_sport_id",
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="garmin_sync.py",
        description="Download Garmin Connect activities for the Overlay app.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    login = subparsers.add_parser("login", help="authenticate and cache tokens")
    add_common_arguments(login)
    login.set_defaults(handler=cmd_login)

    list_parser = subparsers.add_parser(
        "list", help="list recent activities (compact by default)",
    )
    add_common_arguments(list_parser)
    add_date_arguments(list_parser)
    list_parser.add_argument("--json", action="store_true", help="print raw JSON")
    list_parser.set_defaults(handler=cmd_list)

    show = subparsers.add_parser("show", help="show one activity's metadata")
    add_common_arguments(show)
    show.add_argument("activity_id", help="Garmin activity ID")
    show.add_argument("--json", action="store_true", help="print raw JSON")
    show.set_defaults(handler=cmd_show)

    download = subparsers.add_parser(
        "download", help="download original activity files incrementally",
    )
    add_common_arguments(download)
    add_date_arguments(download)
    download.add_argument("--ids", help="comma-separated activity IDs")
    download.add_argument("--dry-run", action="store_true", help="list without downloading")
    download.add_argument("--force", action="store_true", help="re-download existing files")
    download.add_argument("--delay", type=float, default=0.5, help="seconds between downloads")
    add_filename_mode_argument(download)
    download.set_defaults(handler=cmd_download)

    rename = subparsers.add_parser(
        "rename", help="rename cached files using Garmin activity names",
    )
    add_common_arguments(rename)
    rename.add_argument("--dry-run", action="store_true", help="show renames without changing files")
    add_filename_mode_argument(rename)
    rename.set_defaults(handler=cmd_rename)

    status = subparsers.add_parser("status", help="summarize the local activity cache")
    add_common_arguments(status)
    status.add_argument("--files", action="store_true", help="list cached files")
    status.set_defaults(handler=cmd_status)

    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.WARNING,
        format="%(levelname)s %(name)s: %(message)s",
    )

    try:
        args.handler(args)
        return 0
    except GarminSyncError as exc:
        print(f"error: {exc}", file=sys.stderr)
        if args.verbose:
            LOG.debug("garmin_sync failure", exc_info=True)
        return 1
    except KeyboardInterrupt:
        print("\nCancelled.", file=sys.stderr)
        return 130
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        if args.verbose:
            LOG.exception("Unhandled error")
        return 1


if __name__ == "__main__":
    venv_python = ROOT / "env" / "venv" / "bin" / "python"
    if venv_python.is_file() and Path(sys.executable).resolve() != venv_python.resolve():
        # The shebang uses python3 from PATH; switch to the project venv.
        os.execv(
            str(venv_python),
            [str(venv_python), str(Path(__file__).resolve()), *sys.argv[1:]],
        )
    sys.exit(main())
