#!/usr/bin/env python3
"""Generate FIT/TCX/GPX fixtures for the parser tests.

The three formats describe the same 120-second ride so the decoders can be
checked against each other. The FIT file uses compressed-timestamp headers
after the first record, which is the tricky path in the decoder.
"""

import math
import struct
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "test" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

COUNT = 120
START = datetime(2026, 5, 17, 7, 10, tzinfo=timezone.utc)
START_TS = int(START.timestamp())
FIT_EPOCH = 631065600
SPEED = 7.5

ENUM = 0x00
SINT8 = 0x01
UINT8 = 0x02
SINT32 = 0x85
UINT16 = 0x84
UINT32 = 0x86
UINT32Z = 0x8C


def sample(index):
    distance = index * SPEED
    latitude = 59.91 + distance / 111320.0
    longitude = 10.752
    return {
        "t": START_TS + index,
        "fit_t": START_TS + index - FIT_EPOCH,
        "lat": latitude,
        "lon": longitude,
        "alt": 120.0 + 0.5 * index + 2.0 * math.sin(index / 5.0),
        "hr": 120 + index % 40,
        "cad": 85 + index % 10,
        "dist": distance,
        "speed": SPEED,
        "power": 200 + index % 50,
        "temp": 14,
    }


SAMPLES = [sample(i) for i in range(COUNT)]


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------- FIT encoder

CRC_TABLE = [
    0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
    0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400,
]


def crc16(data):
    crc = 0
    for byte in data:
        tmp = CRC_TABLE[crc & 0x0F]
        crc = ((crc >> 4) & 0x0FFF) ^ tmp ^ CRC_TABLE[byte & 0x0F]
        tmp = CRC_TABLE[crc & 0x0F]
        crc = ((crc >> 4) & 0x0FFF) ^ tmp ^ CRC_TABLE[(byte >> 4) & 0x0F]
    return crc & 0xFFFF


def u8(value):
    return struct.pack("<B", value)


def s8(value):
    return struct.pack("<b", value)


def u16(value):
    return struct.pack("<H", value)


def u32(value):
    return struct.pack("<I", value)


def s32(value):
    return struct.pack("<i", value)


def definition(local_type, global_number, fields):
    out = bytearray([0x40 | local_type, 0x00, 0x00])
    out += struct.pack("<H", global_number)
    out.append(len(fields))
    for number, size, base_type in fields:
        out += bytes([number, size, base_type])
    return bytes(out)


def data_message(local_type, payload):
    return bytes([local_type]) + payload


def record_payload(item):
    return (
        s32(round(item["lat"] * (2**31) / 180.0))
        + s32(round(item["lon"] * (2**31) / 180.0))
        + u16(round((item["alt"] + 500.0) * 5.0))
        + u8(item["hr"])
        + u8(item["cad"])
        + u32(round(item["dist"] * 100.0))
        + u16(round(item["speed"] * 1000.0))
        + u16(item["power"])
        + s8(item["temp"])
    )


def build_fit():
    data = bytearray()

    file_id_fields = [
        (0, 1, ENUM), (1, 2, UINT16), (2, 2, UINT16),
        (3, 4, UINT32Z), (4, 4, UINT32),
    ]
    data += definition(0, 0, file_id_fields)
    data += data_message(0, (
        u8(4) + u16(1) + u16(1234) + u32(987654321) + u32(SAMPLES[0]["fit_t"])
    ))

    record_fields = [
        (253, 4, UINT32),
        (0, 4, SINT32), (1, 4, SINT32), (2, 2, UINT16),
        (3, 1, UINT8), (4, 1, UINT8), (5, 4, UINT32),
        (6, 2, UINT16), (7, 2, UINT16), (13, 1, SINT8),
    ]
    data += definition(1, 20, record_fields)
    for index, item in enumerate(SAMPLES):
        if index == 0:
            payload = u32(item["fit_t"]) + record_payload(item)
            data += data_message(1, payload)
        else:
            header = 0x80 | (1 << 5) | (item["fit_t"] & 0x1F)
            data += bytes([header]) + record_payload(item)

    session_fields = [
        (253, 4, UINT32), (2, 4, UINT32), (5, 1, ENUM),
        (7, 4, UINT32), (8, 4, UINT32), (9, 4, UINT32),
        (11, 2, UINT16), (14, 2, UINT16), (15, 2, UINT16),
        (16, 1, UINT8), (17, 1, UINT8), (18, 1, UINT8), (19, 1, UINT8),
        (20, 2, UINT16), (21, 2, UINT16), (22, 2, UINT16), (23, 2, UINT16),
    ]
    data += definition(2, 18, session_fields)

    hearts = [item["hr"] for item in SAMPLES]
    cadences = [item["cad"] for item in SAMPLES]
    powers = [item["power"] for item in SAMPLES]
    session_payload = (
        u32(SAMPLES[-1]["fit_t"])
        + u32(SAMPLES[0]["fit_t"])
        + u8(2)
        + u32(COUNT * 1000)
        + u32(COUNT * 1000)
        + u32(round(SAMPLES[-1]["dist"] * 100))
        + u16(60)
        + u16(round((SPEED * 1000)))
        + u16(round((SPEED * 1000)))
        + u8(round(sum(hearts) / len(hearts)))
        + u8(max(hearts))
        + u8(round(sum(cadences) / len(cadences)))
        + u8(max(cadences))
        + u16(round(sum(powers) / len(powers)))
        + u16(max(powers))
        + u16(60)
        + u16(0)
    )
    data += data_message(2, session_payload)

    header = bytearray([14, 0x20])
    header += struct.pack("<H", 2132)
    header += struct.pack("<I", len(data))
    header += b".FIT"
    header += struct.pack("<H", crc16(header[:12]))

    blob = bytes(header) + bytes(data)
    blob += struct.pack("<H", crc16(blob))
    (OUT / "ride.fit").write_bytes(blob)


def build_workout_fit():
    """Structured run: lap intensity lives on the referenced workout_step."""
    data = bytearray()

    data += definition(0, 27, [(254, 2, UINT16), (7, 1, ENUM)])
    for index, intensity in enumerate([2, 0, 4, 3]):
        data += data_message(0, u16(index) + u8(intensity))

    data += definition(1, 19, [
        (7, 4, UINT32), (8, 4, UINT32), (9, 4, UINT32),
        (23, 1, ENUM), (71, 2, UINT16),
    ])
    laps = [
        (300000, 100000, 0xFF, 0),
        (240000, 100000, 0xFF, 1),
        (90000, 20000, 0xFF, 2),
        (300000, 100000, 0xFF, 3),
        (60000, 100000, 1, 0xFFFF),
    ]
    for elapsed, distance, intensity, step in laps:
        data += data_message(1, (
            u32(elapsed) + u32(elapsed) + u32(distance)
            + u8(intensity) + u16(step)
        ))

    header = bytearray([14, 0x20])
    header += struct.pack("<H", 2132)
    header += struct.pack("<I", len(data))
    header += b".FIT"
    header += struct.pack("<H", crc16(header[:12]))

    blob = bytes(header) + bytes(data)
    blob += struct.pack("<H", crc16(blob))
    (OUT / "workout.fit").write_bytes(blob)


# ---------------------------------------------------------------- TCX / GPX

def build_tcx():
    hearts = [item["hr"] for item in SAMPLES]
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<TrainingCenterDatabase',
        '  xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"',
        '  xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">',
        "  <Activities>",
        '    <Activity Sport="Biking">',
        f"      <Id>{iso(START_TS)}</Id>",
        f'      <Lap StartTime="{iso(START_TS)}">',
        f"        <TotalTimeSeconds>{COUNT}</TotalTimeSeconds>",
        f'        <DistanceMeters>{SAMPLES[-1]["dist"]:.1f}</DistanceMeters>',
        f'        <MaximumSpeed>{SPEED:.1f}</MaximumSpeed>',
        "        <Calories>60</Calories>",
        f"        <AverageHeartRateBpm><Value>{round(sum(hearts) / len(hearts))}</Value></AverageHeartRateBpm>",
        f"        <MaximumHeartRateBpm><Value>{max(hearts)}</Value></MaximumHeartRateBpm>",
        "        <Intensity>Active</Intensity>",
        "        <Cadence>89</Cadence>",
        "        <TriggerMethod>Manual</TriggerMethod>",
        "        <Track>",
    ]
    for item in SAMPLES:
        lines.extend([
            "          <Trackpoint>",
            f"            <Time>{iso(item['t'])}</Time>",
            "            <Position>",
            f"              <LatitudeDegrees>{item['lat']:.7f}</LatitudeDegrees>",
            f"              <LongitudeDegrees>{item['lon']:.7f}</LongitudeDegrees>",
            "            </Position>",
            f"            <AltitudeMeters>{item['alt']:.1f}</AltitudeMeters>",
            f"            <DistanceMeters>{item['dist']:.1f}</DistanceMeters>",
            f"            <HeartRateBpm><Value>{item['hr']}</Value></HeartRateBpm>",
            f"            <Cadence>{item['cad']}</Cadence>",
            "            <Extensions>",
            "              <ns3:TPX>",
            f"                <ns3:Speed>{SPEED:.1f}</ns3:Speed>",
            f"                <ns3:Watts>{item['power']}</ns3:Watts>",
            "              </ns3:TPX>",
            "            </Extensions>",
            "          </Trackpoint>",
        ])
    lines.extend([
        "        </Track>",
        "      </Lap>",
        "    </Activity>",
        "  </Activities>",
        "</TrainingCenterDatabase>",
    ])
    (OUT / "ride.tcx").write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_gpx():
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="fixture"',
        '  xmlns="http://www.topografix.com/GPX/1/1"',
        '  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">',
        "  <metadata><name>Fjell test ride</name></metadata>",
        "  <trk>",
        "    <name>Fjell test ride</name>",
        "    <type>cycling</type>",
        "    <trkseg>",
    ]
    for item in SAMPLES:
        lines.extend([
            f'      <trkpt lat="{item["lat"]:.7f}" lon="{item["lon"]:.7f}">',
            f"        <ele>{item['alt']:.1f}</ele>",
            f"        <time>{iso(item['t'])}</time>",
            "        <extensions>",
            "          <gpxtpx:TrackPointExtension>",
            f"            <gpxtpx:hr>{item['hr']}</gpxtpx:hr>",
            f"            <gpxtpx:cad>{item['cad']}</gpxtpx:cad>",
            f"            <gpxtpx:atemp>{item['temp']:.1f}</gpxtpx:atemp>",
            "          </gpxtpx:TrackPointExtension>",
            f"          <power>{item['power']}</power>",
            "        </extensions>",
            "      </trkpt>",
        ])
    lines.extend([
        "    </trkseg>",
        "  </trk>",
        "</gpx>",
    ])
    (OUT / "ride.gpx").write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_zip():
    with zipfile.ZipFile(OUT / "ride.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(OUT / "ride.fit", "ride.fit")
        archive.writestr("notes.txt", "not an activity")


if __name__ == "__main__":
    build_fit()
    build_workout_fit()
    build_tcx()
    build_gpx()
    build_zip()
    for path in sorted(OUT.iterdir()):
        print(f"{path.name}: {path.stat().st_size} bytes")
