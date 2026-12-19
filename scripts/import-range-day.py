"""Validate a JW Golf 1.0 handoff locally. --upload creates a private session, never a link."""
import argparse
import datetime
import hashlib
from html.parser import HTMLParser
import json
import os
import re
import uuid
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError
from zipfile import ZipFile


class Transcript(HTMLParser):
    """Keep only paragraph text in the reel description, never supplied markup."""
    def __init__(self):
        super().__init__()
        self.lines = []
        self.description = self.paragraph = False

    def handle_starttag(self, tag, attrs):
        if tag == "details":
            self.description = dict(attrs).get("id") == "description"
        if self.description and tag == "p":
            self.paragraph = True
            self.lines.append("")

    def handle_endtag(self, tag):
        if tag == "details":
            self.description = False
        if tag == "p":
            self.paragraph = False

    def handle_data(self, text):
        if self.description and self.paragraph:
            self.lines[-1] += text


def prepare(archive):
    (manifest,) = [p for p in archive.namelist() if p.split("/")[-1] == "SHA256SUMS.txt"]
    root = manifest.removesuffix("SHA256SUMS.txt")
    sums = {}
    for line in archive.read(manifest).decode().splitlines():
        digest, name = line.split(maxsplit=1)
        sums[name] = digest

    def read(path, limit=1_000_000):
        if archive.getinfo(root + path).file_size > limit:
            raise ValueError(f"File too large: {path}")
        data = archive.read(root + path)
        if hashlib.sha256(data).hexdigest() != sums[path]:
            raise ValueError(f"Checksum mismatch: {path}")
        return data

    source = json.loads(read("data/session.json"))
    session = source["session"]
    datetime.date.fromisoformat(session["date"])
    if (source["format_version"] != "1.0" or session["landing_measured"]
            or session["shot_count"] != len(source["shots"])
            or session["club_count"] != len(source["clubs"])):
        raise ValueError("Expected a complete JW Golf 1.0 estimated-carry session")
    shots = {s["id"] for s in source["shots"]}
    replay = source["replay"]
    if (len(shots) != len(source["shots"]) or not source["pairs"]
            or any(len(p["shot_ids"]) != 2 or not set(p["shot_ids"]) <= shots
                   for p in source["pairs"])):
        raise ValueError("Check shot IDs and replay pairs")

    files = {}
    for key, ext in (("reel", "mp4"), ("hero", "jpg"), ("preview", "jpg"),
                     ("quick_card", "png"), ("detailed_card", "png")):
        name = source["media"][key]
        if not re.fullmatch(r"media/[\w .-]+\." + ext, name):
            raise ValueError(f"Unexpected {key} filename")
        files[f"{key}.{ext}"] = read("web/" + name, 52_428_800)
    for shot in {s for p in source["pairs"] for s in p["shot_ids"]}:
        asset = replay["assets"][shot]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", shot) or asset["image"] != f"replay/{shot}.jpg":
            raise ValueError("Unexpected replay filename")
        files[f"shot-{shot}.jpg"] = read("web/" + asset["image"], 8_000_000)

    def select(row, fields):
        return {key: row[key] for key in fields.split()}

    transcript = Transcript()
    transcript.feed(read("web/index.html").decode())
    # This allowlist is also the data visible to anyone holding a session link.
    report = {
        "session": select(session, "display_name date source carry_model model_flagged_count measured_spin_count"),
        "interpretation": select(source["interpretation"], "carry warning"),
        "coaching": select(source["coaching"], "headline strength focus caution wood_ball_speed_advantage_mph"),
        "practice": select(source["practice"], "club title order constants ball_mph_min launch_deg_min "
                            "launch_deg_max baseline_hit_ids baseline_attempts repeat_if_shorter_hits_at_least scope"),
        "quick_targets": [select(t, "club target_yd note") for t in source["quick_targets"]],
        "clubs": [select(c, "club name n ball_mph_p50 club_mph_p50 launch_deg_p50 ratio_p50 "
                         "carry_est_yd_p25 carry_est_yd_p50 carry_est_yd_p75 model_flagged_n") for c in source["clubs"]],
        "shots": [select(s, "id club ball_mph club_mph launch_deg ratio spin_rpm spin_method "
                         "carry_yd_est model_outside_limits") for s in source["shots"]],
        "pairs": [select(p, "shot_ids initial_frame title comparison observation caution") for p in source["pairs"]],
        "replay": select(replay, "fps crop_xywh_px frame_min frame_max columns tile_px last_rest_frame first_trace_frame"),
        "traces": {shot: a["early_path_px"] for shot, a in replay["assets"].items() if shot in shots},
        "captions": read("web/media/en.vtt").decode(),
        "transcript": transcript.lines,
    }
    return session["id"], report, files


def upload(slug, source_id, report, files):
    base = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

    def request(path, method="GET", body=None, mime="application/json"):
        headers = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": mime}
        if body is not None and not isinstance(body, bytes):
            body = json.dumps(body, allow_nan=False).encode()
        req = Request(base + path, data=body, headers=headers, method=method)
        try:
            with urlopen(req, timeout=120) as res:
                raw = res.read()
                return json.loads(raw) if raw else None
        except HTTPError as exc:
            raise RuntimeError(f"{method} {path} failed ({exc.code}) {exc.read()[:200]}") from None

    (golfer,) = request("/rest/v1/golfers?" + urlencode({"select": "id,display_name", "slug": "eq." + slug}))
    session = report["session"]
    if golfer["display_name"].split()[0].casefold() != session["display_name"].split()[0].casefold():
        raise ValueError("The golfer and handoff names do not match")
    query = {"select": "id", "golfer_id": "eq." + golfer["id"], "source_id": "eq." + source_id}
    if request("/rest/v1/range_days?" + urlencode(query)):
        raise ValueError("This session already exists. Open it from the passport.")
    day_id = str(uuid.uuid4())
    storage = "/storage/v1/object/range-days"
    types = {"mp4": "video/mp4", "png": "image/png", "jpg": "image/jpeg"}
    uploaded = []
    try:
        for filename, data in files.items():
            path = f"{day_id}/{filename}"
            request(storage + "/" + path, "POST", data, types[filename.split(".")[-1]])
            uploaded.append(path)
    except Exception:
        if uploaded:
            request(storage, "DELETE", {"prefixes": uploaded})
        raise
    # Only register the session once all media is present. A lost response
    # here can still mean success, so don't delete registered media on timeout.
    print("Uploaded media for", day_id, flush=True)
    request("/rest/v1/range_days", "POST", {
        "id": day_id, "golfer_id": golfer["id"], "source_id": source_id,
        "played_on": session["date"], "headline": report["coaching"]["headline"],
        "report": report, "media": list(files),
    })
    print("Owner review: /training/?session=" + day_id)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip_file")
    parser.add_argument("--upload", metavar="GOLFER_SLUG")
    args = parser.parse_args()
    with ZipFile(args.zip_file) as archive:
        source_id, report, files = prepare(archive)
    print(report["session"]["date"], len(report["shots"]), "shots,", len(files), "verified media files")
    if args.upload:
        upload(args.upload, source_id, report, files)
