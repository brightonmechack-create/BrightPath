#!/usr/bin/env python3
"""BrightPath : lit plusieurs flux d'offres et écrit new-offers.json.

Aucune installation : Python seul. Lancé plusieurs fois par jour par GitHub Actions.
Le robot ne copie que le titre, le lien, la date de publication, le type, le pays
et la date limite quand elle est écrite dans l'annonce. Il n'invente rien :
tout reste « à vérifier » sur la page de l'annonce.

Pour ajouter une source : ajoute un bloc dans SOURCES.
"""
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

SOURCES = [
    {
        "name": "burundijobs.bi",
        "url": "https://www.burundijobs.bi/?feed=job_feed",
        "prefix": "https://www.burundijobs.bi/",
        "country": "Burundi",
        "type": "emploi",
    },
    {
        "name": "opportunitiesforafricans.com",
        "url": "https://www.opportunitiesforafricans.com/feed/",
        "prefix": "https://www.opportunitiesforafricans.com/",
        "country": None,        # lu dans les catégories de l'annonce
        "type": None,           # lu dans les catégories de l'annonce
        "keep_other": True,
    },
    {
        "name": "cameroondesks.com",
        "url": "https://www.cameroondesks.com/feeds/posts/default?alt=rss",
        "prefix": "https://www.cameroondesks.com/",
        "country": "Cameroun",
        "type": None,
        "keep_other": False,    # on ne garde que emplois, stages, bourses, bénévolat
    },
]

MAX_AGE_DAYS = 30
MAX_PER_SOURCE = 30
OUT = "new-offers.json"

TYPE_WORDS = [
    ("stage", ("intern", "stage", "attachment", "pupillage", "traineeship")),
    ("bourse", ("scholarship", "bourse", "fellowship")),
    ("benevolat", ("volunteer", "volontariat", "benevolat", "bénévolat")),
    ("emploi", ("job", "emploi", "recrutement", "vacanc", "career")),
]
SKIP_WORDS = ("resultat", "résultat", "communique", "communiqué")

COUNTRIES = {
    "kenya": "Kenya", "nigeria": "Nigeria", "ghana": "Ghana", "uganda": "Ouganda",
    "tanzania": "Tanzanie", "rwanda": "Rwanda", "burundi": "Burundi", "ethiopia": "Éthiopie",
    "south africa": "Afrique du Sud", "cameroon": "Cameroun", "cameroun": "Cameroun",
    "senegal": "Sénégal", "sénégal": "Sénégal", "ivory coast": "Côte d'Ivoire",
    "côte d'ivoire": "Côte d'Ivoire", "mali": "Mali", "niger": "Niger", "togo": "Togo",
    "benin": "Bénin", "bénin": "Bénin", "burkina faso": "Burkina Faso", "zambia": "Zambie",
    "zimbabwe": "Zimbabwe", "malawi": "Malawi", "egypt": "Égypte", "morocco": "Maroc",
    "algeria": "Algérie", "tunisia": "Tunisie", "dr congo": "RD Congo", "drc": "RD Congo",
    "congo": "Congo", "gabon": "Gabon", "madagascar": "Madagascar", "mozambique": "Mozambique",
    "namibia": "Namibie", "botswana": "Botswana", "sierra leone": "Sierra Leone",
    "liberia": "Liberia", "gambia": "Gambie", "somalia": "Somalie", "sudan": "Soudan",
    "south sudan": "Soudan du Sud", "angola": "Angola", "chad": "Tchad", "guinea": "Guinée",
    "mauritius": "Maurice", "lesotho": "Lesotho", "eswatini": "Eswatini",
}

MONTHS = {m: i + 1 for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"])}
FR_MONTHS = {"janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5,
             "juin": 6, "juillet": 7, "août": 8, "aout": 8, "septembre": 9,
             "octobre": 10, "novembre": 11, "décembre": 12, "decembre": 12}
ALL_MONTHS = {**MONTHS, **FR_MONTHS}

RE_DL_EN = re.compile(r"(?:application\s+)?deadline\s*:?\s*(?:on\s+)?([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})", re.I)
RE_DL_EN2 = re.compile(r"(?:application\s+)?deadline\s*:?\s*(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})", re.I)
RE_DL_FR = re.compile(r"date\s+limite\s*:?\s*(?:le\s+)?(\d{1,2})(?:er)?\s+([A-Za-zéèêûô]+)\s+(\d{4})", re.I)


def strip_tags(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(s or ""))).strip()


def find_deadline(text):
    """Renvoie AAAA-MM-JJ si une date limite claire est écrite dans le texte, sinon None."""
    for rx, order in ((RE_DL_EN, "mdy"), (RE_DL_EN2, "dmy"), (RE_DL_FR, "dmy")):
        m = rx.search(text)
        if not m:
            continue
        a, b, y = m.groups()
        month_s, day_s = (a, b) if order == "mdy" else (b, a)
        month = ALL_MONTHS.get(month_s.lower())
        if not month:
            continue
        try:
            return datetime(int(y), month, int(day_s)).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def detect_type(cats, fixed):
    if fixed:
        return fixed
    low = [c.lower() for c in cats]
    for t, words in TYPE_WORDS:
        if any(w in c for c in low for w in words):
            return t
    return None


def detect_country(cats, fixed):
    if fixed:
        return fixed
    for c in cats:
        key = c.strip().lower()
        if key in COUNTRIES:
            return COUNTRIES[key]
    return None


def parse_feed(raw, src, now):
    """Renvoie la liste des offres récentes d'une source. Gère les flux collés en double."""
    text = raw.decode("utf-8", errors="replace")
    parts = ["<?xml" + p for p in text.split("<?xml") if p.strip()]
    items, seen = [], set()
    for part in parts:
        try:
            root = ET.fromstring(part.encode("utf-8"))
        except ET.ParseError:
            continue
        for it in root.iter("item"):
            title = html.unescape((it.findtext("title") or "").strip())
            link = (it.findtext("link") or "").strip()
            pub = (it.findtext("pubDate") or "").strip()
            cats = [(c.text or "").strip() for c in it.findall("category") if (c.text or "").strip()]
            if not title or not link.startswith(src["prefix"]) or link in seen:
                continue
            if any(w in c.lower() for c in cats for w in SKIP_WORDS):
                continue
            try:
                date = parsedate_to_datetime(pub)
                if date.tzinfo is None:
                    date = date.replace(tzinfo=timezone.utc)
            except (TypeError, ValueError):
                continue
            if now - date > timedelta(days=MAX_AGE_DAYS) or date > now + timedelta(days=2):
                continue
            typ = detect_type(cats, src["type"])
            if typ is None:
                if not src.get("keep_other", False):
                    continue
                typ = "autre"
            desc = strip_tags(it.findtext("description"))
            deadline = find_deadline(desc)
            if deadline and deadline < now.strftime("%Y-%m-%d"):
                continue  # date limite déjà passée
            org = (it.findtext("company") or "").strip()
            seen.add(link)
            items.append({
                "title": title[:160],
                "org": org[:100],
                "link": link,
                "published": date.strftime("%Y-%m-%d"),
                "type": typ,
                "country": detect_country(cats, src["country"]),
                "deadline": deadline,
                "source": src["name"],
            })
    items.sort(key=lambda i: i["published"], reverse=True)
    return items[:MAX_PER_SOURCE]


def main():
    now = datetime.now(timezone.utc)
    all_items, ok_sources = [], 0
    for src in SOURCES:
        req = urllib.request.Request(src["url"], headers={"User-Agent": "BrightPathBot/1.0"})
        try:
            raw = urllib.request.urlopen(req, timeout=30).read()
        except Exception as e:  # une source qui ne répond pas ne bloque pas les autres
            print("Flux inaccessible :", src["name"], e)
            continue
        items = parse_feed(raw, src, now)
        print(src["name"], ":", len(items), "offres")
        all_items.extend(items)
        ok_sources += 1
    if ok_sources == 0:
        print("Aucune source n'a répondu : on garde l'ancien fichier.")
        sys.exit(0)
    all_items.sort(key=lambda i: i["published"], reverse=True)
    data = {"updated": now.strftime("%Y-%m-%d %H:%M UTC"), "items": all_items}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(len(all_items), "offres écrites dans", OUT)


if __name__ == "__main__":
    main()