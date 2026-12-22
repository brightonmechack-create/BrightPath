#!/usr/bin/env python3
"""BrightPath : robot des offres du monde entier.
Lit 3 sources gratuites (Remotive, Arbeitnow, Jobicy) et ajoute les annonces
récentes dans new-offers.json, sans effacer celles des autres sources."""
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

FILE = "new-offers.json"
MAX_PER_SOURCE = 30
MAX_AGE_DAYS = 30
ALLOWED = {"remotive.com": "Remotive", "www.arbeitnow.com": "Arbeitnow", "jobicy.com": "Jobicy"}
SOURCES = set(ALLOWED.values())


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "BrightPath/1.0 (brightpath.bi)", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def to_date(v):
    """Rend une date au format AAAA-MM-JJ, ou None."""
    try:
        if isinstance(v, (int, float)):
            return datetime.fromtimestamp(v, tz=timezone.utc).strftime("%Y-%m-%d")
        s = str(v).strip()
        if s.isdigit():
            return datetime.fromtimestamp(int(s), tz=timezone.utc).strftime("%Y-%m-%d")
        return datetime.strptime(s[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
    except Exception:
        return None


def clean(v, n=120):
    return " ".join(str(v or "").split())[:n]


def make(title, link, published, org, country, source):
    title, link, published = clean(title, 140), clean(link, 400), to_date(published)
    if not title or not published or not link.startswith("https://"):
        return None
    host = urlparse(link).hostname or ""
    if ALLOWED.get(host) != source:
        return None
    return {"title": title, "link": link, "published": published, "type": "emploi",
            "org": clean(org, 80), "country": clean(country, 40) or "À vérifier", "source": host}


def parse_remotive(d):
    out = []
    for j in d.get("jobs", []):
        out.append(make(j.get("title"), j.get("url"), j.get("publication_date"),
                        j.get("company_name"), j.get("candidate_required_location") or "À distance", "Remotive"))
    return out


def parse_arbeitnow(d):
    out = []
    for j in d.get("data", []):
        place = "À distance" if j.get("remote") else j.get("location")
        out.append(make(j.get("title"), j.get("url"), j.get("created_at"), j.get("company_name"), place, "Arbeitnow"))
    return out


def parse_jobicy(d):
    out = []
    for j in d.get("jobs", []):
        geo = j.get("jobGeo")
        if isinstance(geo, list):
            geo = ", ".join(geo)
        out.append(make(j.get("jobTitle"), j.get("url"), j.get("pubDate"), j.get("companyName"), geo or "À distance", "Jobicy"))
    return out


FEEDS = [
    ("Remotive", "https://remotive.com/api/remote-jobs", parse_remotive),
    ("Arbeitnow", "https://www.arbeitnow.com/api/job-board-api", parse_arbeitnow),
    ("Jobicy", "https://jobicy.com/api/v2/remote-jobs?count=50", parse_jobicy),
]


def main():
    limit = (datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)).strftime("%Y-%m-%d")
    fresh, ok = [], 0
    for name, url, parse in FEEDS:
        try:
            items = [i for i in parse(get_json(url)) if i and i["published"] >= limit]
            items.sort(key=lambda i: i["published"], reverse=True)
            fresh += items[:MAX_PER_SOURCE]
            ok += 1
            print(name, ":", len(items[:MAX_PER_SOURCE]), "annonces")
        except Exception as e:
            print(name, ": erreur", e, file=sys.stderr)
        time.sleep(2)
    if ok == 0:
        print("Aucune source n'a répondu : on ne change rien.")
        return
    try:
        with open(FILE, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            data = {}
    except Exception:
        data = {}
    keep = [i for i in data.get("items", []) if i.get("source") not in ALLOWED]
    seen, merged = set(), []
    for i in fresh + keep:
        if i["link"] not in seen:
            seen.add(i["link"])
            merged.append(i)
    merged.sort(key=lambda i: i.get("published", ""), reverse=True)
    data["items"] = merged
    with open(FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print("Total :", len(merged), "annonces dans", FILE)


if __name__ == "__main__":
    main()
