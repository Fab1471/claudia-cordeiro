"""Atualiza data/channel-data.json com os vídeos recentes do canal (feed público do YouTube).

Uso: python update_videos.py
Sai com código 1 se o feed falhar, para que o GitHub Action mostre o erro em vez de seguir em silêncio.
"""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

CHANNEL_ID = "UC3mG0u4UdTtil7tAHAWMEmw"
CHANNEL_HANDLE = "@claudiacordeirooficial3172"
RSS_URL = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "channel-data.json"

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}

# Whole-word keywords: "bras" must not match "obras" or "Brasil"
VLOG_RE = re.compile(r"\bvlog\b")
BRECHO_RE = re.compile(r"\b(brás|bras|revender|vender|brechó|brecho|shopee|loja|produtos|fiado)\b")
PAPO_RE = re.compile(r"\b(adsense|monetização|monetizacao|bate-papo|insônia|insonia|conversar)\b")


class FeedError(RuntimeError):
    """The feed answered, but not with usable data."""


def classify_video(title: str, is_short: bool) -> tuple[str, str]:
    """Classifica o vídeo em uma das categorias da landing page."""
    if is_short:
        return "shorts", "Shorts"
    lower = title.lower()
    if VLOG_RE.search(lower):
        return "vlogs", "Vlogs & Casa"
    if BRECHO_RE.search(lower):
        return "brecho", "Brechó & Vendas"
    if PAPO_RE.search(lower):
        return "papo", "Papo Sincero"
    return "vlogs", "Vlogs & Casa"


def fetch_rss_items(timeout: int = 15) -> list[dict]:
    """Busca e interpreta o feed Atom oficial do YouTube (15 envios mais recentes)."""
    req = urllib.request.Request(
        RSS_URL,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; ChannelLandingPage/1.0)",
            "Accept-Language": "pt-BR,pt;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        xml_bytes = resp.read()

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as exc:
        raise FeedError(f"feed is not valid XML: {exc}") from exc

    items: list[dict] = []
    for entry in root.findall("atom:entry", NS):
        vid_el = entry.find("yt:videoId", NS)
        title_el = entry.find("atom:title", NS)
        pub_el = entry.find("atom:published", NS)
        link_el = entry.find("atom:link", NS)
        stats_el = entry.find(".//media:statistics", NS)

        if vid_el is None or title_el is None:
            continue

        video_id = (vid_el.text or "").strip()
        if not VIDEO_ID_RE.match(video_id):
            continue  # Unexpected id format: skip instead of publishing it into the page
        title = (title_el.text or "").strip()
        href = link_el.attrib.get("href", "") if link_el is not None else ""
        is_short = "/shorts/" in href
        published_at = (pub_el.text or "").strip() if pub_el is not None else ""

        views_count = None
        if stats_el is not None:
            digits = re.sub(r"\D", "", stats_el.attrib.get("views", ""))
            views_count = int(digits) if digits else None

        category, category_label = classify_video(title, is_short)
        items.append(
            {
                "id": video_id,
                "title": title,
                "isShort": is_short,
                "category": category,
                "categoryLabel": category_label,
                "viewsCount": views_count,
                "publishedAt": published_at,
                "url": f"https://www.youtube.com/shorts/{video_id}"
                if is_short
                else f"https://www.youtube.com/watch?v={video_id}",
            }
        )

    if not items:
        # An empty feed would otherwise look like a successful sync with nothing new
        raise FeedError("feed returned no videos")
    return items


def load_current() -> dict:
    """Lê o catálogo atual ou cria um vazio (sem números fixos de inscritos ou vídeos)."""
    if DATA_PATH.exists():
        return json.loads(DATA_PATH.read_text(encoding="utf-8"))
    return {
        "channel": {
            "name": "Claudia Cordeiro Oficial",
            "handle": CHANNEL_HANDLE,
            "channelId": CHANNEL_ID,
        },
        "items": [],
    }


def merge_items(current_items: list[dict], fresh_items: list[dict]) -> list[dict]:
    """Mescla o feed com o catálogo. inLatestFeed marca quais views acabaram de ser lidas."""
    by_id: dict[str, dict] = {}
    for item in current_items:
        if item.get("id"):
            by_id[item["id"]] = {**item, "inLatestFeed": False}

    for fresh in fresh_items:
        existing = by_id.get(fresh["id"], {})
        merged = {**existing, **fresh, "inLatestFeed": True}
        if fresh["viewsCount"] is None:
            # Feed sent no statistics for this entry: keep the last known count, if any
            merged["viewsCount"] = existing.get("viewsCount", 0)
        by_id[fresh["id"]] = merged

    return sorted(by_id.values(), key=lambda x: x.get("publishedAt") or "", reverse=True)


def write_atomically(path: Path, text: str) -> None:
    """Grava num arquivo temporário e troca de uma vez: quem lê nunca vê o JSON pela metade."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=".channel-data-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as tmp:
            tmp.write(text)
        os.replace(tmp_name, path)
    except BaseException:
        Path(tmp_name).unlink(missing_ok=True)
        raise


def update_channel_data() -> tuple[dict, bool]:
    """Sincroniza com o feed. Retorna (payload, changed); só grava se algo mudou."""
    fresh = fetch_rss_items()
    current = load_current()
    merged = merge_items(current.get("items", []), fresh)

    if merged == current.get("items"):
        return current, False

    payload = {
        **current,
        "lastUpdated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "youtube-rss",
        "items": merged,
    }
    write_atomically(DATA_PATH, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    return payload, True


def main() -> int:
    try:
        payload, changed = update_channel_data()
    except Exception as exc:  # noqa: BLE001 - report any failure and exit non-zero
        print(f"ERRO: não foi possível atualizar os vídeos: {exc}", file=sys.stderr)
        return 1

    in_feed = sum(1 for item in payload["items"] if item.get("inLatestFeed"))
    if changed:
        print(f"Atualizado: {len(payload['items'])} itens ({in_feed} do feed atual) em {DATA_PATH}")
    else:
        print("Sem mudanças no feed; arquivo mantido.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
