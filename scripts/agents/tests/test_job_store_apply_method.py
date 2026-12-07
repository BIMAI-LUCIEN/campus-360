"""save_offer picks the apply method from the fields it really has (task 25.17).

Fake cursor only: no database, no network.
Run from scripts/agents: python -m unittest discover -s tests -p "test_*.py"
"""

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from job_store import JobStore  # noqa: E402


class FakeCursor:
    def __init__(self, recorder):
        self.recorder = recorder

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=None):
        self.recorder.append((" ".join(sql.split()), params))

    def fetchall(self):
        return []

    def fetchone(self):
        return ("00000000-0000-0000-0000-000000000001",)


class FakeConn:
    def __init__(self):
        self.executed = []

    def cursor(self, *args, **kwargs):
        return FakeCursor(self.executed)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def saved_apply_method(source_url="https://www.linkedin.com/jobs/view/1", **field_overrides) -> str:
    fields = {"title": "Stagiaire", "company": "FAYAT Group", "city": "Yaoundé", "deadline": None,
              "duration": None, "stipend": None, "contact_email": None, "contact_whatsapp": None,
              "apply_url": None, "skills": [], "summary": ""}
    fields.update(field_overrides)
    store = JobStore.__new__(JobStore)
    store.dry_run = False
    store.conn = FakeConn()
    item = {"platform": "LINKEDIN", "title": "Stagiaire", "url": source_url,
            "snippet": "x", "flyer_url": None, "published_at": None}
    decision = {"status": "published", "kind": "stage", "confidence": 0.85, "reason": "ok"}
    store.save_offer(item, {"fields": fields, "evidence": {}}, decision)
    insert = next(params for sql, params in store.conn.executed if "insert into public.stage_jobs" in sql)
    return insert[4]  # apply_method, 5th placeholder of the insert


class ApplyMethodTests(unittest.TestCase):
    def test_whatsapp_wins(self):
        self.assertEqual(saved_apply_method(contact_whatsapp="+237699999999",
                                            contact_email="rh@x.cm", apply_url="https://x/1"), "WHATSAPP")

    def test_email_when_no_whatsapp(self):
        self.assertEqual(saved_apply_method(contact_email="rh@x.cm", apply_url="https://x/1"), "EMAIL")

    def test_link_when_only_a_url(self):
        self.assertEqual(saved_apply_method(apply_url="https://www.linkedin.com/jobs/view/1"), "LINK")

    def test_no_link_when_the_source_is_not_https(self):
        # The app only opens https: such an offer must not promise a site it cannot open.
        self.assertEqual(saved_apply_method(source_url="http://x.cm/1", apply_url="http://x.cm/1"), "PHYSICAL")
        self.assertEqual(saved_apply_method(source_url=None), "PHYSICAL")

    def test_physical_when_nothing(self):
        self.assertEqual(saved_apply_method(source_url=None), "PHYSICAL")

    def test_existing_company_gets_missing_email_and_whatsapp_backfilled(self):
        class ExistingCompanyCursor(FakeCursor):
            def fetchall(self):
                return [("00000000-0000-0000-0000-000000000099", "Horus Investment Capital")]

        class ExistingCompanyConn(FakeConn):
            def cursor(self, *args, **kwargs):
                return ExistingCompanyCursor(self.executed)

        store = JobStore.__new__(JobStore)
        store.dry_run = False
        store.conn = ExistingCompanyConn()
        item = {"platform": "CAMEROON_JOBS", "title": "Analyste", "url": "https://cm.minajobs.net/emplois/1",
                "snippet": "x", "flyer_url": None, "published_at": None}
        fields = {"title": "Analyste", "company": "Horus Investment Capital", "city": "Douala", "deadline": None,
                  "duration": None, "stipend": None, "contact_email": "rh@horus-ic.com", "contact_whatsapp": None,
                  "apply_url": None, "skills": [], "summary": ""}
        store.save_offer(item, {"fields": fields, "evidence": {}},
                         {"status": "published", "kind": "stage", "confidence": 0.9, "reason": "ok"})
        updates = [(sql, params) for sql, params in store.conn.executed if "update public.stage_companies" in sql]
        self.assertEqual(len(updates), 1)
        self.assertIn("rh@horus-ic.com", updates[0][1])

    def test_structured_evaluation_extracts_email_from_description(self):
        from offer_pipeline import structured_evaluation
        item = {
            "platform": "LINKEDIN",
            "kind_hint": "stage",
            "title": "Stagiaire commercial",
            "company": "Adidjo et Services SARL",
            "location": "Douala, Cameroon",
            "url": "https://cm.linkedin.com/jobs/view/123",
            "description": "Envoyez votre CV à careers@adidjo.cm avant le 30 novembre.",
        }
        _, extraction = structured_evaluation(item)
        self.assertEqual(extraction["fields"]["contact_email"], "careers@adidjo.cm")
        self.assertEqual(extraction["evidence"]["contact_email"], "careers@adidjo.cm")


if __name__ == "__main__":
    unittest.main()
