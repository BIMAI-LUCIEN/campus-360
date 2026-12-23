"""Orchestrator LinkedIn wiring tests: fake agents, fake store, no network, no database.

Run from scripts/agents: python -m unittest discover -s tests -p "test_*.py"
"""

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import orchestrator  # noqa: E402
from orchestrator import ScraperOrchestrator  # noqa: E402
from company_check_agent import CompanyCheckAgent  # noqa: E402
from offer_page_reader import OfferPageReader  # noqa: E402
import in_app_push_notifier_agent as notifier  # noqa: E402

notifier.N8N_INGESTION_SECRET = ""  # a test run never reaches the real API


class FakeTreg:
    def __init__(self, configured=True, items=None):
        self.configured, self.items = configured, items or []
        self.live, self.calls, self.resets = False, [], 0

    def is_configured(self):
        return self.configured

    def reset_run(self):
        self.resets += 1

    def search_jobs(self, query, kind="emploi", max_results=10):
        self.calls.append(kind)
        return [dict(item, kind_hint=kind) for item in self.items]

    def fetch_details(self, items):
        self.detail_batches = getattr(self, "detail_batches", 0) + 1
        return items


class FakeSource:
    def __init__(self, items=None, configured=False):
        self.items, self.configured, self.calls = items or [], configured, 0

    def is_configured(self):
        return self.configured

    def __getattr__(self, name):
        # Any search_* / scrape_* method of a collector.
        def collect(*args, **kwargs):
            self.calls += 1
            return list(self.items)
        return collect


class FakeStore:
    added_today = 0
    instances = []

    def __init__(self, dry_run=False, connect=True):
        self.dry_run = dry_run
        self.expired = 0
        self.finished = None
        FakeStore.instances.append(self)

    def recent_offers(self):
        return []

    def count_added_today(self):
        return FakeStore.added_today

    def expire_due_offers(self):
        self.expired += 1
        return 0

    def start_run(self, sources):
        return "run-1"

    def finish_run(self, run_id, collected, statuses, cap_reached, error=None):
        self.finished = {"run_id": run_id, "collected": collected, "cap_reached": cap_reached, "error": error}

    def close(self):
        pass


def make(treg, linkedin_rss=None, cameroon=None):
    orch = ScraperOrchestrator.__new__(ScraperOrchestrator)
    orch.treg_linkedin_agent = treg
    orch.linkedin_agent = linkedin_rss or FakeSource()
    orch.apify_agent = FakeSource()
    orch.facebook_agent = FakeSource()
    orch.web_agent = FakeSource()
    orch.cameroon_agent = cameroon or FakeSource()
    orch.ocr_agent = FakeSource()
    orch.ai_agent = FakeSource()
    orch.db_ingestor = FakeSource()
    orch.company_checker = CompanyCheckAgent(api_key="", cli_path="")
    orch.page_reader = OfferPageReader(api_key="", cli_path="")
    return orch


OFFER = {"platform": "LINKEDIN", "title": "Supply Chain Intern", "company": "ReliefWeb",
         "location": "Cameroon", "url": "https://www.linkedin.com/jobs/view/2", "snippet": "x"}


@mock.patch.object(orchestrator, "JobStore", FakeStore)
class OrchestratorLinkedInTests(unittest.TestCase):
    def setUp(self):
        FakeStore.added_today = 0
        FakeStore.instances = []
    def run_pipeline(self, orch, **kwargs):
        decision = {"status": "pending_review", "kind": "stage", "confidence": 0.5, "reason": "test", "stage": "verifier"}
        with mock.patch.object(orchestrator, "process_offer", return_value=decision) as process:
            summary = orch.run_full_pipeline(query="informatique", platforms=kwargs.pop("platforms", ["LINKEDIN", "CAMEROON_JOBS"]),
                                             limit_per_platform=2, **kwargs)
        return summary, process

    def test_treg_not_configured_falls_back_and_other_sources_run(self):
        treg, rss, cameroon = FakeTreg(configured=False), FakeSource(), FakeSource()
        self.run_pipeline(make(treg, rss, cameroon), dry_run=True, live=False)
        self.assertEqual(treg.calls, [])
        self.assertEqual(rss.calls, 1)
        self.assertEqual(cameroon.calls, 2)  # internships, then jobs

    def test_live_run_calls_treg_for_internships_then_jobs(self):
        treg, rss = FakeTreg(items=[OFFER]), FakeSource()
        summary, process = self.run_pipeline(make(treg, rss), live=True)
        self.assertEqual(treg.calls, ["stage", "emploi"])
        self.assertEqual(process.call_count, 2)
        self.assertEqual(rss.calls, 0)
        self.assertEqual(treg.detail_batches, 1)
        self.assertEqual(treg.resets, 1)

    def test_dry_run_never_enables_paid_source(self):
        treg = FakeTreg(items=[OFFER])
        orch = make(treg)
        self.run_pipeline(orch, dry_run=True, live=True)
        self.assertFalse(treg.live)
        self.assertEqual(treg.calls, [])

    def test_empty_treg_answer_uses_fallback(self):
        treg, rss = FakeTreg(items=[]), FakeSource()
        self.run_pipeline(make(treg, rss), live=True)
        self.assertEqual(treg.calls, ["stage", "emploi"])
        self.assertEqual(rss.calls, 1)

    def test_default_platforms_come_from_config(self):
        treg = FakeTreg(configured=False)
        summary, _ = self.run_pipeline(make(treg), platforms=None, dry_run=True)
        self.assertEqual(summary["platforms"], orchestrator.config.DEFAULT_PLATFORMS)


@mock.patch.object(orchestrator, "JobStore", FakeStore)
class DailyCapTests(unittest.TestCase):
    def setUp(self):
        FakeStore.instances = []

    def run_pipeline(self, orch, added_today, **kwargs):
        FakeStore.added_today = added_today
        decision = {"status": "published", "kind": "stage", "confidence": 0.85, "reason": "ok", "stage": "verifier"}
        with mock.patch.object(orchestrator, "process_offer", return_value=decision) as process, \
                mock.patch.object(orchestrator.ScraperOrchestrator, "_trigger_job_alerts") as self.alerts, \
                mock.patch.object(orchestrator.config, "DAILY_OFFER_CAP", 20):
            summary = orch.run_full_pipeline(query="informatique", platforms=["LINKEDIN"], limit_per_platform=5, **kwargs)
        return summary, process

    def test_cap_already_reached_skips_paid_collection(self):
        treg = FakeTreg(items=[OFFER])
        summary, process = self.run_pipeline(make(treg), added_today=20, live=True)
        self.assertEqual(treg.calls, [])
        self.assertEqual(process.call_count, 0)
        self.assertEqual(self.alerts.call_count, 0)
        self.assertTrue(summary["cap_reached"])
        self.assertTrue(FakeStore.instances[0].finished["cap_reached"])

    def test_one_slot_left_processes_one_offer(self):
        treg = FakeTreg(items=[OFFER])
        summary, process = self.run_pipeline(make(treg), added_today=19, live=True)
        self.assertEqual(process.call_count, 1)
        self.assertEqual(summary["added_today"], 20)
        self.assertTrue(summary["cap_reached"])

    def test_under_cap_processes_everything(self):
        treg = FakeTreg(items=[OFFER])
        summary, process = self.run_pipeline(make(treg), added_today=0, live=True)
        self.assertEqual(process.call_count, 2)
        self.assertEqual(self.alerts.call_count, 1)  # one trigger per run, not one push per offer
        self.assertFalse(summary["cap_reached"])

    def test_dry_run_never_triggers_alerts(self):
        self.run_pipeline(make(FakeTreg(items=[OFFER])), added_today=0, dry_run=True)
        self.assertEqual(self.alerts.call_count, 0)

    def test_real_run_expires_and_journals_dry_run_does_not(self):
        self.run_pipeline(make(FakeTreg()), added_today=0, live=True)
        real = FakeStore.instances[-1]
        self.assertEqual(real.expired, 1)
        self.assertEqual(real.finished["run_id"], "run-1")
        self.run_pipeline(make(FakeTreg()), added_today=0, dry_run=True)
        dry = FakeStore.instances[-1]
        self.assertEqual(dry.expired, 0)
        self.assertIsNone(dry.finished["run_id"])


class SeenStore(FakeStore):
    urls, titles, offers = set(), set(), []

    def recent_offers(self):
        return list(SeenStore.offers)

    def seen_sources(self):
        return set(SeenStore.urls), set(SeenStore.titles)


class AlreadySeenTests(unittest.TestCase):
    """Items seen on a previous run are skipped before the paid page read and the models."""

    def run_pipeline(self, items):
        orch = make(FakeTreg(configured=False))
        decision = {"status": "pending_review", "kind": "stage", "confidence": 0.5, "reason": "test", "stage": "verifier"}
        with mock.patch.object(orchestrator, "JobStore", SeenStore),                 mock.patch.object(orchestrator, "process_offer", return_value=decision) as process,                 mock.patch.object(orchestrator.ScraperOrchestrator, "_enrich_with_full_page") as enrich:
            summary = orch.run_full_pipeline(platforms=["LINKEDIN"], dry_run=True, preloaded_items=items)
        return summary, process, enrich

    def tearDown(self):
        SeenStore.urls, SeenStore.titles, SeenStore.offers = set(), set(), []

    def test_known_url_is_skipped_before_page_read(self):
        SeenStore.urls = {OFFER["url"]}
        summary, process, enrich = self.run_pipeline([dict(OFFER)])
        self.assertEqual(summary["already_seen"], 1)
        self.assertEqual(process.call_count, 0)
        self.assertEqual(enrich.call_count, 0)

    def test_google_news_redirect_matched_by_title(self):
        SeenStore.titles = {"offre d'emploi digital manager startimes"}
        news = {"platform": "CAMEROON_WEB", "title": "Offre d'emploi Digital Manager StarTimes",
                "url": "https://news.google.com/rss/articles/abc", "snippet": "x"}
        summary, process, _ = self.run_pipeline([news])
        self.assertEqual(summary["already_seen"], 1)
        self.assertEqual(process.call_count, 0)

    def test_same_title_on_a_direct_url_is_not_skipped(self):
        SeenStore.titles = {OFFER["title"].lower()}
        summary, process, _ = self.run_pipeline([dict(OFFER)])
        self.assertEqual(summary["already_seen"], 0)
        self.assertEqual(process.call_count, 1)

    def test_known_company_and_title_skipped(self):
        SeenStore.offers = [{"company": "ReliefWeb", "title": "Supply Chain Intern"}]
        summary, process, _ = self.run_pipeline([dict(OFFER, url="https://www.linkedin.com/jobs/view/99")])
        self.assertEqual(summary["already_seen"], 1)
        self.assertEqual(process.call_count, 0)

    def test_new_item_goes_through(self):
        summary, process, enrich = self.run_pipeline([dict(OFFER)])
        self.assertEqual(summary["already_seen"], 0)
        self.assertEqual(process.call_count, 1)


class SearchTermsTests(unittest.TestCase):
    def test_words_are_not_repeated(self):
        self.assertEqual(orchestrator._search_terms("stage", "stage Cameroun", "", "Cameroun"), "stage Cameroun")
        self.assertEqual(orchestrator._search_terms("recrutement emploi", "stage Cameroun", " Douala", "Cameroun"),
                         "recrutement emploi stage Cameroun Douala")


class JobAlertsTriggerTests(unittest.TestCase):
    def test_without_secret_no_network_call(self):
        with mock.patch.object(notifier.requests, "post") as post:
            self.assertEqual(notifier.InAppPushNotifierAgent().trigger_job_alerts()["status"], "not_configured")
        post.assert_not_called()

    def test_calls_mobile_api_with_the_secret(self):
        response = mock.Mock(status_code=200)
        response.json.return_value = {"ok": True, "jobs": 2, "matchAlerts": 1, "digests": 3}
        with mock.patch.object(notifier, "N8N_INGESTION_SECRET", "s3cret"), \
                mock.patch.object(notifier.requests, "post", return_value=response) as post:
            result = notifier.InAppPushNotifierAgent().trigger_job_alerts()
        self.assertEqual(result["jobs"], 2)
        self.assertTrue(post.call_args.args[0].endswith("/api/mobile/stages/alerts"))
        self.assertEqual(post.call_args.kwargs["headers"], {"x-n8n-api-key": "s3cret"})

    def test_api_error_is_reported_not_raised(self):
        with mock.patch.object(notifier, "N8N_INGESTION_SECRET", "s3cret"), \
                mock.patch.object(notifier.requests, "post", side_effect=OSError("down")):
            self.assertEqual(notifier.InAppPushNotifierAgent().trigger_job_alerts()["status"], "error")


if __name__ == "__main__":
    unittest.main()
