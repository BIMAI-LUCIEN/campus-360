"""
Campus 360 — Persistence for the offer pipeline (direct Postgres, psycopg2).

Writes exactly what was extracted: no invented location, duration, stipend or email.
"""

import json
import logging
from datetime import date, datetime, timedelta, timezone

import psycopg2
import psycopg2.extras

from config import DATABASE_URL
from daily_cap import cameroon_day_start_utc
from company_check_agent import VERIFIED_SCORE
from verifier_agent import normalize_company

logger = logging.getLogger("JobStore")
DEFAULT_LIFETIME_DAYS = 30
UNKNOWN_COMPANY = "Entreprise à identifier (voir la source)"
MAX_DESCRIPTION_CHARS = 20000  # same limit as the stage_jobs check (migration 0018)


class JobStore:
    def __init__(self, dry_run: bool = False, connect: bool = True):
        """connect=False (dry-run only): no database at all, not even reads."""
        self.dry_run = dry_run
        if dry_run and (not connect or not DATABASE_URL):
            self.conn = None
        else:
            self.conn = psycopg2.connect(DATABASE_URL, sslmode="require")

    def close(self):
        if self.conn:
            self.conn.close()

    # --- daily cap, expiry and run journal (migration 0014) ------------------------
    # None of these may stop a scraping run: a failure is logged and the run goes on.

    def count_added_today(self, now: datetime = None) -> int:
        """Scraped offers added since the start of the Cameroon day (published or pending review)."""
        if not self.conn:
            return 0
        try:
            with self.conn.cursor() as cur:
                cur.execute(
                    """select count(*) from public.stage_jobs
                        where source = 'SCRAPED' and status in ('published', 'pending_review')
                          and created_at >= %s""",
                    (cameroon_day_start_utc(now),),
                )
                return int(cur.fetchone()[0])
        except Exception as error:
            self.conn.rollback()
            logger.warning(f"Comptage des offres du jour impossible ({type(error).__name__}) : plafond non appliqué.")
            return 0

    def expire_due_offers(self) -> int:
        """Published offers whose expires_at has passed become 'expired'. Returns how many."""
        if self.dry_run or not self.conn:
            return 0
        try:
            with self.conn, self.conn.cursor() as cur:
                cur.execute(
                    """update public.stage_jobs set status = 'expired'
                        where status = 'published' and expires_at is not null and expires_at < now()"""
                )
                count = cur.rowcount or 0
            if count:
                logger.info(f"{count} offre(s) expirée(s) retirée(s) de l'application.")
            return count
        except Exception as error:
            logger.warning(f"Expiration des offres impossible ({type(error).__name__}) : migration 0014 appliquée ?")
            return 0

    def start_run(self, sources: list, window_label: str = "manuel"):
        """Opens a stage_scrape_runs row for a real run. Returns its id, or None (dry-run, error)."""
        if self.dry_run or not self.conn:
            return None
        try:
            with self.conn, self.conn.cursor() as cur:
                cur.execute(
                    """insert into public.stage_scrape_runs (window_label, sources) values (%s, %s) returning id""",
                    (window_label, list(sources or [])),
                )
                return str(cur.fetchone()[0])
        except Exception as error:
            logger.warning(f"Journal du passage impossible ({type(error).__name__}) : migration 0014 appliquée ?")
            return None

    def finish_run(self, run_id, collected: int, statuses: dict, cap_reached: bool, error: str = None):
        if not run_id or self.dry_run or not self.conn:
            return
        try:
            with self.conn, self.conn.cursor() as cur:
                cur.execute(
                    """update public.stage_scrape_runs
                          set finished_at = now(), collected = %s, published = %s, pending_review = %s,
                              rejected = %s, deferred = %s, cap_reached = %s, error = %s
                        where id = %s""",
                    (collected, statuses.get("published", 0), statuses.get("pending_review", 0),
                     statuses.get("rejected", 0), statuses.get("deferred", 0), cap_reached,
                     (error or None) and error[:500], run_id),
                )
        except Exception as err:
            logger.warning(f"Clôture du journal du passage impossible ({type(err).__name__}).")

    def recent_offers(self, days: int = 60) -> list:
        """Recent offers (any status) used for duplicate detection."""
        if not self.conn:
            return []
        with self.conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """select j.title, c.name as company from public.stage_jobs j
                     join public.stage_companies c on c.id = j.company_id
                    where j.created_at > now() - make_interval(days => %s)""",
                (days,),
            )
            return [dict(row) for row in cur.fetchall()]

    # Rejections that a later run can overturn: the page was not read or the models were down.
    RETRYABLE_REJECTIONS = ("texte trop court", "analyse IA indisponible")

    def seen_sources(self, days: int = 45) -> tuple:
        """(urls, titles) of items already stored or rejected for good, so a run does not pay
        again to read and analyze them. A failure returns empty sets: the run goes on."""
        if not self.conn:
            return set(), set()
        try:
            with self.conn.cursor() as cur:
                cur.execute(
                    """select source_url, null from public.stage_jobs
                        where source_url is not null and created_at > now() - make_interval(days => %s)
                       union all
                       select source_url, source_title from public.stage_job_rejections
                        where created_at > now() - make_interval(days => %s) and not (reason = any(%s))""",
                    (days, days, list(self.RETRYABLE_REJECTIONS)),
                )
                rows = cur.fetchall()
        except Exception as err:
            self.conn.rollback()
            logger.warning(f"Lecture des sources déjà vues impossible ({type(err).__name__}).")
            return set(), set()
        urls = {url for url, _ in rows if url}
        titles = {title.strip().lower() for _, title in rows if title and title.strip()}
        return urls, titles

    # --- automatic review (agent 6) ------------------------------------------------
    def pending_offers(self, limit: int = 40) -> list:
        """Scraped offers waiting for review, oldest first, with what the reviewer reads."""
        if not self.conn:
            return []
        with self.conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """select j.id::text as id, j.title, j.description, j.kind::text as kind, j.location,
                          j.apply_method::text as apply_method, j.source_url, j.source_published_at, j.expires_at,
                          j.review_reason, j.created_at, c.name as company,
                          coalesce(nullif(c.contact_email, ''), j.evidence->>'contact_email') as contact_email,
                          c.contact_whatsapp
                     from public.stage_jobs j
                     join public.stage_companies c on c.id = j.company_id
                    where j.status = 'pending_review' and j.source = 'SCRAPED'
                    order by j.created_at
                    limit %s""",
                (limit,),
            )
            return [dict(row) for row in cur.fetchall()]

    def settle_review(self, job_id: str, status: str, reason: str, reviewer: str, company: str = None) -> bool:
        """Publishes or rejects a pending offer. `company` replaces an unidentified one.
        Returns False when the offer was no longer pending (an admin got there first)."""
        if self.dry_run or not self.conn:
            return False
        with self.conn, self.conn.cursor() as cur:
            company_id = self._company_id(cur, company, {}, None) if company else None
            cur.execute(
                """update public.stage_jobs
                      set status = %s, review_reason = %s, reviewed_at = now(), reviewed_by = %s,
                          company_id = coalesce(%s, company_id),
                          company_normalized = coalesce(%s, company_normalized)
                    where id = %s and status = 'pending_review'""",
                (status, reason[:500], reviewer, company_id, normalize_company(company) if company else None, job_id),
            )
            return cur.rowcount > 0

    def log_rejection(self, stage: str, reason: str, item: dict):
        if self.dry_run or not self.conn:
            return
        with self.conn, self.conn.cursor() as cur:
            cur.execute(
                """insert into public.stage_job_rejections (stage, reason, source_platform, source_url, source_title, source_text)
                   values (%s, %s, %s, %s, %s, %s)""",
                (stage, reason[:500], item.get("platform"), item.get("url"), (item.get("title") or "")[:300], (item.get("snippet") or "")[:4000]),
            )

    def known_company(self, name: str):
        """{'status', 'kyb_score'} of an already stored company, or None. Read by the field-check agent."""
        if not self.conn:
            return None
        normalized = normalize_company(name)
        with self.conn.cursor() as cur:
            cur.execute("select name, status::text, kyb_score from public.stage_companies")
            for existing_name, status, kyb_score in cur.fetchall():
                if normalize_company(existing_name) == normalized:
                    return {"status": status, "kyb_score": kyb_score}
        return None

    def _company_id(self, cur, name: str, fields: dict, industry: str, check: dict = None) -> str:
        normalized = normalize_company(name)
        # Field check (agent 5): online presence score; never lowers a status set by an admin.
        kyb = (check or {}).get("kyb_score")
        verified = kyb is not None and kyb >= VERIFIED_SCORE
        cur.execute("select id, name from public.stage_companies")
        for company_id, existing_name in cur.fetchall():
            if normalize_company(existing_name) == normalized:
                email = (fields.get("contact_email") or "").strip()
                whatsapp = (fields.get("contact_whatsapp") or "").strip() or None
                if kyb is not None or email or whatsapp:
                    cur.execute(
                        """update public.stage_companies
                              set kyb_score = case when %s is not null then greatest(kyb_score, %s) else kyb_score end,
                                  status = case when %s and status = 'UNVERIFIED' then 'VERIFIED'::company_status else status end,
                                  contact_email = case when coalesce(contact_email, '') = '' and %s <> '' then %s else contact_email end,
                                  contact_whatsapp = case when coalesce(contact_whatsapp, '') = '' and %s is not null then %s else contact_whatsapp end
                            where id = %s""",
                        (kyb, kyb or 0, verified, email, email, whatsapp, whatsapp, company_id),
                    )
                return company_id
        cur.execute(
            """insert into public.stage_companies (name, industry, address, contact_email, contact_whatsapp, status, kyb_score)
               values (%s, %s, %s, %s, %s, %s, %s) returning id""",
            (name, industry or "Non précisé", fields.get("city") or "", fields.get("contact_email") or "", fields.get("contact_whatsapp"),
             "VERIFIED" if verified else "UNVERIFIED", kyb or 0),
        )
        return cur.fetchone()[0]

    def save_offer(self, item: dict, extraction: dict, decision: dict) -> str:
        """Inserts the offer with its pipeline status. Returns the job id (or 'dry_run')."""
        fields, evidence = extraction["fields"], extraction["evidence"]
        if self.dry_run:
            return "dry_run"
        if fields.get("contact_whatsapp"):
            apply_method = "WHATSAPP"
        elif fields.get("contact_email"):
            apply_method = "EMAIL"
        elif str(item.get("url") or "").lower().startswith("https://"):
            # Only the URL of the posting is known: the student applies there (task 25.17).
            # The app opens source_url (item["url"]) and refuses anything but https.
            apply_method = "LINK"
        else:
            apply_method = "PHYSICAL"
        expires_at = datetime.now(timezone.utc) + timedelta(days=DEFAULT_LIFETIME_DAYS)
        if fields.get("deadline"):
            try:
                expires_at = datetime.combine(date.fromisoformat(fields["deadline"][:10]), datetime.max.time(), timezone.utc)
            except ValueError:
                pass
        with self.conn, self.conn.cursor() as cur:
            # Only pending offers can lack a company; the reviewer identifies it from the source.
            company_name = fields.get("company") or UNKNOWN_COMPANY
            company_id = self._company_id(cur, company_name, fields, item.get("field"), decision.get("company_check"))
            cur.execute(
                """insert into public.stage_jobs (
                     company_id, title, description, requirements, apply_method, source, location, duration, stipend,
                     flyer_url, expires_at, kind, status, confidence, review_reason, evidence, source_url,
                     source_published_at, company_normalized)
                   values (%s, %s, %s, %s, %s, 'SCRAPED', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                   returning id""",
                (
                    company_id,
                    (fields.get("title") or item.get("title") or "")[:200],
                    # Full text as published by the source, never the AI summary.
                    (item.get("description") or item.get("snippet") or "")[:MAX_DESCRIPTION_CHARS],
                    fields.get("skills") or [],
                    apply_method,
                    fields.get("city"),
                    fields.get("duration"),
                    fields.get("stipend"),
                    item.get("flyer_url"),
                    expires_at,
                    decision["kind"],
                    decision["status"],
                    decision["confidence"],
                    decision["reason"][:500] if decision["status"] != "published" else None,
                    json.dumps({**evidence, "contact_email": fields.get("contact_email"), "apply_url": fields.get("apply_url"),
                                "company_check": decision.get("company_check")}),
                    item.get("url"),
                    item.get("published_at"),
                    normalize_company(company_name),
                ),
            )
            return str(cur.fetchone()[0])
