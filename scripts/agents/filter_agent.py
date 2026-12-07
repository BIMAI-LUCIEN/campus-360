"""
Campus 360 — Agent 1: hard-rule filter (no AI, deterministic, free).

Drops posts that can never be a valid internship/job offer before any model call.
Returns (ok, reason).
"""

import re
import unicodedata
from datetime import date

MIN_TEXT_LENGTH = 80

# Personal posts, candidate profiles and other noise.
NOISE_PATTERNS = [
    r"profil\s*cv", r"cvth[èe]que", r"candidat\s*ayant\s*un\s*niveau",
    r"officiellement\s*stagiaire", r"j'ai\s*trouv[ée]\s*(un|mon)\s*stage", r"trouv[ée]\s*mon\s*stage",
    r"je\s*cherche\s*un\s*(stage|emploi)", r"en\s*recherche\s*(active\s*)?de\s*stage",
    r"demande\s*de\s*rapport\s*de\s*stage", r"cherche\s*rapport\s*de\s*stage",
    r"nouvelle\s*aventure\s*commence",
    r"comment\s+d[ée]poser\s+(sa|votre|une)\s+candidature\s+spontan[ée]e",
]
# Public competitive exams are not offers.
EXAM_PATTERNS = [
    r"\bconcours\b", r"[ée]l[èe]ves?[\s-]*ma[îi]tres?", r"\bENIET\b", r"\bENS\b.*\badmission",
    r"avis\s*de\s*concours", r"recrutement\s*de\s*\d[\d\s]*\s*[ée]l[èe]ves",
]
# Paid trainings dressed up as offers.
TRAINING_PATTERNS = [
    r"formation\s*(payante|en\s*\w+\s*avec\s*immersion)", r"frais\s*de\s*(formation|inscription)",
    r"inscription\s*:\s*\d", r"co[uû]t\s*de\s*la\s*formation", r"\bregistration\s+fees?\b",
]
FOREIGN_PATTERNS = [
    r"\bmadagascar\b", r"\bambositra\b", r"\bc[ôo]te\s*d'ivoire\b", r"\babidjan\b", r"\bdakar\b", r"\bs[ée]n[ée]gal\b",
    r"\bmalaysia\b", r"\bmalaisie\b", r"\bkuala\s*lumpur\b", r"\bbahasa\s+malaysia\b",
    r"\bburkina\s*faso\b", r"\bouagadougou\b", r"\bsabtoana\b",
    r"\bhauts[- ]de[- ]france\b", r"\bbilly[- ]berclau\b", r"\bdouvrin\b",
]
# Company directory / index pages on job boards (not an individual job posting).
DIRECTORY_URL_PATTERNS = [
    r"minajobs\.net/stages-emplois-a/",
    r"minajobs\.net/entreprises/",
]
DIRECTORY_TITLE_PATTERNS = [
    r"^offres?\s+d['’]emplois?\s+et\s+recrutement\s+chez\b",
    r"\brecrute\s*:\s*offres?\s+d['’]emploi\b",
]
CONTACT_PATTERNS = [
    r"[\w.+-]+@[\w-]+\.[\w.]+", r"(\+?237)?\s*6[\d\s]{8,}", r"https?://", r"postuler", r"candidature",
    r"envoy(er|ez)\s*(votre\s*)?(cv|dossier)", r"whatsapp",
]
# Video-only social posts (TikTok, Reels, Shorts) cannot be verified without full transcription.
VIDEO_PLATFORMS = {"TIKTOK"}
VIDEO_URL_PATTERNS = [
    r"(?:^|//|\.)tiktok\.com(?:/|$|\?)",
    r"(?:^|//|\.)vm\.tiktok\.com(?:/|$|\?)",
    r"(?:^|//|\.)vt\.tiktok\.com(?:/|$|\?)",
    r"facebook\.com/.*/reels?/",
    r"facebook\.com/reel/",
    r"(?:^|//|\.)fb\.watch(?:/|$|\?)",
    r"instagram\.com/reels?/",
    r"youtube\.com/shorts/",
    r"(?:^|//|\.)youtu\.be(?:/|$|\?)",
]


def _matches(patterns: list, text: str) -> bool:
    return any(re.search(pattern, text, re.IGNORECASE) for pattern in patterns)


# "fondée en 2016", "since 2018": the company's history, not the date of the post.
HISTORY_YEAR = re.compile(
    r"(fond[ée]e?s?|cr[ée]{2}e?s?|cr[ée]ation|depuis|founded|established|since|incorporated)\s+(en|in|le|de|l'an)?\s*(20[12]\d)",
    re.IGNORECASE,
)


def _has_past_year_only(text: str, today: date) -> bool:
    """True when the post mentions years and all of them are in the past."""
    text = HISTORY_YEAR.sub(" ", text)
    years = {int(y) for y in re.findall(r"\b(20[12]\d)\b", text)}
    return bool(years) and max(years) < today.year


def is_video_source(source_url: str = "", platform: str = "") -> bool:
    """True when the item originates from TikTok or a video-only URL (Reels, Shorts, fb.watch)."""
    if (platform or "").strip().upper() in VIDEO_PLATFORMS:
        return True
    url = (source_url or "").strip()
    return bool(url and _matches(VIDEO_URL_PATTERNS, url))


def filter_post(
    title: str,
    text: str,
    company: str = None,
    today: date = None,
    has_contact: bool = False,
    source_url: str = "",
    platform: str = "",
) -> tuple:
    """has_contact: the collector already found a link, email or WhatsApp number for this post."""
    if is_video_source(source_url=source_url, platform=platform):
        return False, "source vidéo non vérifiable"
    if (source_url and _matches(DIRECTORY_URL_PATTERNS, source_url)) or (title and _matches(DIRECTORY_TITLE_PATTERNS, title.strip())):
        return False, "page annuaire d'entreprise (pas une offre individuelle)"
    today = today or date.today()
    # NFKC turns the decorative bold letters of social posts back into plain letters.
    full = unicodedata.normalize("NFKC", f"{title or ''}\n{text or ''}")
    if len(full.strip()) < MIN_TEXT_LENGTH:
        return False, "texte trop court"
    if _matches(NOISE_PATTERNS, full):
        return False, "post personnel ou bruit"
    if _matches(EXAM_PATTERNS, full):
        return False, "concours"
    if _matches(TRAINING_PATTERNS, full):
        return False, "formation payante"
    if _matches(FOREIGN_PATTERNS, full) and not re.search(r"cameroun|douala|yaound", full, re.IGNORECASE):
        return False, "hors Cameroun"
    if _has_past_year_only(full, today):
        return False, "annonce datée d'une année passée"
    if not (company and company.strip()) and not has_contact and not _matches(CONTACT_PATTERNS, full):
        return False, "ni entreprise ni moyen de postuler"
    return True, "ok"
