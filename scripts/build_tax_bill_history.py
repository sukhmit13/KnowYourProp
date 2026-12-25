"""Builds server/data/tax_bills from the Cook County Assessor's public tax database (PTAXSIM).

The Assessor publishes one new database a year, after the final bills go out. To refresh:
  1. Find the newest version at https://github.com/ccao-data/ptaxsim (about 1 GB, 10 GB unpacked)
  2. Unpack it:  bunzip2 ptaxsim-YYYY.0.0.db.bz2
  3. python3 scripts/build_tax_bill_history.py ptaxsim-YYYY.0.0.db

Keeps the full-year billed amount for every Chicago parcel (tax codes 70000-79999) for the last
three tax years, plus one earlier year used only to work out the oldest year's change. For the
same years it keeps each exemption on the bill (the reduction in taxable value) and the tax rate
that turns it into dollars.

Each line: PIN, billed cents per year, then per year the exemptions as letter+value and @rate.
"""
import gzip, json, pathlib, sqlite3, sys

YEARS_KEPT = 4
# Letters read back by server/taxBillHistory.ts.
EXEMPTIONS = {"h": "exe_homeowner", "s": "exe_senior", "f": "exe_freeze", "l": "exe_longtime_homeowner", "d": "exe_disabled",
              "v": "exe_vet_dis_lt50 + exe_vet_dis_50_69 + exe_vet_dis_ge70 + exe_vet_dis_100", "r": "exe_vet_returning", "w": "exe_wwii"}
PER_BLOCK = 4000
OUT = pathlib.Path(__file__).resolve().parent.parent / "server" / "data" / "tax_bills"

db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
version, created, url = db.execute("SELECT db_version, created_at, source_url_database FROM metadata").fetchone()
newest = db.execute("SELECT max(year) FROM pin").fetchone()[0]
years = list(range(newest, newest - YEARS_KEPT, -1))

bills = {}
for i, year in enumerate(years):
    rates = dict(db.execute("SELECT DISTINCT tax_code_num, tax_code_rate FROM tax_code WHERE year = ?", (year,)))
    for pin, amount, code, *values in db.execute(
        f"SELECT pin, tax_bill_total, tax_code_num, {', '.join(EXEMPTIONS.values())} FROM pin WHERE year = ? AND tax_code_num BETWEEN '70000' AND '79999'", (year,)):
        row = bills.setdefault(pin, [""] * (2 * YEARS_KEPT))
        row[i] = str(round(amount * 100))
        found = "".join(f"{letter}{value}" for letter, value in zip(EXEMPTIONS, values) if value)
        if found:
            row[YEARS_KEPT + i] = f"{found}@{rates[code]:.6f}"
pins = sorted(bills)
if len(pins) < 850_000 or any(len(p) != 14 or not p.isdigit() for p in pins):
    sys.exit(f"Unexpected parcel list ({len(pins)} parcels). Nothing written.")

OUT.mkdir(parents=True, exist_ok=True)
blocks, offset = [], 0
with open(OUT / "chicago.bin", "wb") as out:
    for start in range(0, len(pins), PER_BLOCK):
        chunk = pins[start:start + PER_BLOCK]
        packed = gzip.compress("".join(f"{p},{','.join(bills[p])}\n" for p in chunk).encode(), 9, mtime=0)
        out.write(packed)
        blocks.append([chunk[0], offset, len(packed)])
        offset += len(packed)
(OUT / "index.json").write_text(json.dumps({
    "source": "Cook County Assessor tax database (PTAXSIM)", "version": version, "published": created[:10], "url": url,
    "years": years, "parcels": len(pins), "blocks": blocks}, separators=(",", ":")) + "\n")
print(f"{len(pins)} parcels, tax years {years}, {offset / 1e6:.1f} MB")
