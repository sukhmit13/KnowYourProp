"""Downloads the City Clerk's zoning reclassification records and reads each application's first pages.

    python3 -I scripts/collect_zoning_records.py <folder>

Needs curl, pdftotext, pdftoppm (poppler-utils) and tesseract. No paid services.
Safe to stop and start again: anything already in the folder is skipped. A full run takes a few hours.
Next step: npx tsx scripts/build_zoning_cases.ts <folder>
That step lists the filings whose built-in text was too garbled to read (unread.json).
Run this again and it reads those from the page images, then build once more.
"""
import datetime, json, os, re, subprocess, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor

if len(sys.argv) != 2:
    sys.exit(__doc__)
os.makedirs(sys.argv[1], exist_ok=True)
os.chdir(sys.argv[1])
for folder in ("det", "txt", "pdf"):
    os.makedirs(folder, exist_ok=True)
CLERK = "https://api.chicityclerkelms.chicago.gov"


def get(path):
    for attempt in range(4):
        try:
            return json.loads(subprocess.run(["curl", "-s", "-m", "40", CLERK + path], capture_output=True, text=True).stdout)
        except ValueError:
            time.sleep(1 + 2 * attempt)
    return None


def matters_of(year):
    # In a fixed order, because the default one shifts between pages and drops records.
    found, skip = [], 0
    search = urllib.parse.quote('"Zoning Reclassification"')
    while True:
        page = get(f"/matter?search={search}&filter={urllib.parse.quote(f'fileYear eq {year}')}&sort=recordNumber%20asc&top=100&skip={skip}")
        if page is None:
            sys.exit(f"The Clerk's list for {year} could not be read. Run this again.")
        found += page["data"]
        skip += 100
        if len(page["data"]) < 100:
            if len({m["matterId"] for m in found}) < page["meta"]["count"]:
                sys.exit(f"The Clerk's list for {year} came back short. Run this again.")
            return found


if not os.path.exists("idx.json"):
    years = range(1990, datetime.date.today().year + 1)
    listed = {m["matterId"]: m for group in ThreadPoolExecutor(6).map(matters_of, years) for m in group}
    json.dump(listed, open("idx.json", "w"))
matters = json.load(open("idx.json"))
print(len(matters), "records", flush=True)


def details(matter):
    file = f"det/{matter}.json"
    if not os.path.exists(file):
        body = get(f"/matter/{matter}")
        if body and body.get("recordNumber"):
            json.dump(body, open(file, "w"))


list(ThreadPoolExecutor(12).map(details, matters))


def application(attachments):
    """The application itself, or else the filing most likely to contain it."""
    name = lambda a: a["fileName"] or ""
    pdfs = [a for a in attachments if a.get("path", "").lower().endswith(".pdf")]
    named = [a for a in pdfs if re.search(r"appli?cation|\bapp\b", name(a), re.I)]
    if named:
        return "app", sorted(named, key=lambda a: ("SO" in name(a), name(a)))[0]
    rest = [a for a in pdfs if not re.search(r"letter|EDS|narrative|plans|notice|exhibit|ordinance\.pdf", name(a), re.I)]
    rest.sort(key=lambda a: (name(a).upper().startswith("SO"), name(a)))
    return ("all", rest[0]) if rest else (None, None)


def output(*command, timeout=240, **more):
    return subprocess.run(command, capture_output=True, text=True, errors="ignore", timeout=timeout, **more).stdout


def scan(matter, pdf, last, first=1):
    """Reads the page images themselves."""
    output("pdftoppm", "-r", "200", "-gray", "-f", str(first), "-l", str(last), pdf, f"pdf/{matter}")
    pages = []
    for image in sorted(f for f in os.listdir("pdf") if f.startswith(matter + "-")):
        pages.append(output("tesseract", f"pdf/{image}", "-", "--psm", "4", timeout=120, env={**os.environ, "OMP_THREAD_LIMIT": "1"}))
        os.remove(f"pdf/{image}")
    return pages


def fetch(url, pdf):
    subprocess.run(["curl", "-sL", "-m", "120", "--retry", "2", "-o", pdf, url])
    return os.path.exists(pdf) and os.path.getsize(pdf) >= 1000


def read(matter):
    file, pdf = f"txt/{matter}.json", f"pdf/{matter}.pdf"
    if os.path.exists(file) or not os.path.exists(f"det/{matter}.json"):
        return
    try:
        kind, chosen = application(json.load(open(f"det/{matter}.json")).get("attachments") or [])
        if not chosen:
            json.dump({"kind": "none"}, open(file, "w"))
            return
        if not fetch(chosen["path"], pdf):
            return
        pages, how = output("pdftotext", "-layout", "-l", "30", pdf, "-").split("\f"), "text"
        words = " ".join(pages)
        if len(words.split()) < 120 or not re.search(r"attorney|applicant", words, re.I):
            pages, how = scan(matter, pdf, 3 if kind == "app" else 8), "ocr"
        json.dump({"kind": kind, "how": how, "file": chosen["fileName"], "path": chosen["path"], "pages": pages}, open(file, "w"))
        os.remove(pdf)
    except Exception as error:
        print("Could not read", matter, str(error)[:100], flush=True)


def reread(matter):
    """Second try for a filing whose built-in text could not be read. The application can sit behind the ordinance."""
    file, pdf = f"txt/{matter}.json", f"pdf/{matter}.pdf"
    try:
        doc = json.load(open(file))
        if doc.get("how") != "text" or "scan" in doc or not fetch(doc["path"], pdf):
            return
        # The garbled text is still good enough to tell which page the form starts on.
        form = [n for n, text in enumerate(doc["pages"], 1) if re.search(r"application\s+for\s+an\s+amendment|representative\s+for|city\s+council\s+review\s+of", text, re.I)]
        doc["scan"] = scan(matter, pdf, form[0] + 1, form[0]) if form else scan(matter, pdf, 3 if doc["kind"] == "app" else 12)
        json.dump(doc, open(file, "w"))
        os.remove(pdf)
    except Exception as error:
        print("Could not reread", matter, str(error)[:100], flush=True)


newest_first = sorted(matters, key=lambda m: -matters[m]["fileYear"])
for start in range(0, len(newest_first), 200):
    list(ThreadPoolExecutor(7).map(read, newest_first[start:start + 200]))
    print(min(start + 200, len(newest_first)), "read", flush=True)
if os.path.exists("unread.json"):
    unread = json.load(open("unread.json"))
    for start in range(0, len(unread), 100):
        list(ThreadPoolExecutor(7).map(reread, unread[start:start + 100]))
        print(min(start + 100, len(unread)), "of", len(unread), "reread", flush=True)
print("DONE")
