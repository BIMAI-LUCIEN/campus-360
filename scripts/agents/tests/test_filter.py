"""Filter agent tests on real-world style posts.

Run from scripts/agents: python -m unittest discover -s tests -p "test_*.py"
"""

import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from filter_agent import filter_post  # noqa: E402

TODAY = date(2026, 10, 14)
LONG = " Les candidats intéressés sont invités à envoyer leur CV et lettre de motivation par email."

CASES = [
    # (title, text, company, expected_ok)
    ("Concours ENIET 2024 : Recrutement de 5 550 Élèves - maîtres", "Le concours ENIET 2024 vise à recruter 5 550 élèves-maîtres." + LONG, "MINESEC", False),
    ("Une nouvelle aventure commence chez Oasis Lounge !", "Une nouvelle aventure commence, merci à toute l'équipe pour l'accueil chaleureux de ce lundi." , "Oasis Lounge", False),
    ("Formation en Usinage avec immersion en entreprise", "Formation en usinage avec immersion en entreprise, frais de formation 150 000 FCFA." + LONG, "Centre", False),
    ("Je cherche un stage en comptabilité", "Bonjour, je cherche un stage en comptabilité à Douala, merci de me contacter." + LONG, None, False),
    ("Officiellement stagiaire chez Orange", "Je suis officiellement stagiaire chez Orange Cameroun depuis ce matin, très content." + LONG, None, False),
    ("Stage à Abidjan", "Offre de stage marketing basée à Abidjan, Côte d'Ivoire, durée 6 mois." + LONG, "Société X", False),
    ("Offre de stage 2023", "Offre de stage valable pour la session 2023 uniquement, dépôt avant décembre 2023." + LONG, "ABC SARL", False),
    ("Stage", "court", "ABC", False),
    ("Stage informatique", "Nous recrutons un stagiaire en informatique pour une durée de trois mois dans nos bureaux du centre-ville.", None, False),
    ("Avis de recrutement : 02 STAGIAIRES PROFESSIONNELS en RH", "SANLAM ALLIANZ Cameroun recrute deux stagiaires professionnels RH à Douala." + LONG, "SANLAM ALLIANZ Cameroun", True),
    ("UNICEF Internship Opportunity in Cameroon", "UNICEF recrute 12 stagiaires en changement social dans plusieurs villes du Cameroun." + LONG, "UNICEF", True),
    ("Offre de stage chez CAMTEL", "CAMTEL propose 115 postes de stages pour les étudiants et jeunes diplômés en 2026." + LONG, "CAMTEL", True),
    ("DEPUTY PROJECT MANAGER at INTERSOS", "INTERSOS recrute un Deputy Project Manager basé à Maroua, contrat de 12 mois." + LONG, "INTERSOS", True),
    ("Stage Pré-Emploi Consultant Junior Contrôle Interne (6 Mois)", "HYST Consulting recrute un consultant junior en contrôle interne pour un stage de 6 mois à Douala." + LONG, "HYST Consulting", True),
    ("Recrutement d'un stagiaire en cuisine", "SOLUTIONS RH+ recrute un stagiaire professionnel en cuisine à Douala. Contact WhatsApp +237 6 99 99 99 99.", None, True),
    ("Stage communication", "La fondation recrute un stagiaire en communication à Yaoundé, postuler via https://fondation.org/jobs avant le 30 novembre 2026.", None, True),
    ("Offre de stage at ORBIT SARL", "ORBIT SARL propose une offre de stage académique et professionnel à Douala, Cameroun." + LONG, "ORBIT SARL", True),
    ("Stage pharmacie", "Pharmacie Well à Yaoundé recherche un stagiaire chef de projet pour 2025-2026." + LONG, "Pharmacie Well", True),
    ("Caissier régional PASSR", "Le projet PASSR recrute un caissier régional à Garoua, dossier à déposer avant le 20 octobre 2026." + LONG, "PASSR", True),
    ("Stage logistique", "IBABEAUTY CAMEROON recrute des stagiaires en logistique pour son centre de distribution à Douala." + LONG, "IBABEAUTY CAMEROON", True),
]


def _case(title: str) -> tuple:
    return next(case for case in CASES if case[0] == title)


class FilterPostTests(unittest.TestCase):
    def _assert_case(self, case: tuple) -> None:
        title, text, company, expected = case
        ok, reason = filter_post(title, text, company, today=TODAY)
        self.assertEqual(ok, expected, f"{title!r}: {reason}")

    def test_cases_table(self):
        for case in CASES:
            with self.subTest(title=case[0]):
                self._assert_case(case)

    def test_noise_bar_rejected(self):
        self._assert_case(_case("Une nouvelle aventure commence chez Oasis Lounge !"))

    def test_foreign_city_rejected(self):
        self._assert_case(_case("Stage à Abidjan"))

    def test_past_year_rejected(self):
        self._assert_case(_case("Offre de stage 2023"))

    def test_short_text_rejected(self):
        self._assert_case(_case("Stage"))

    def test_company_founding_year_is_not_the_post_date(self):
        text = "ICT Channel Development Intern. Notre client est une entreprise qui a été fondée en 2016. Au Cameroun, elle recrute." + LONG
        ok, reason = filter_post("ICT Channel Development Intern", text, "ACME", today=TODAY)
        self.assertTrue(ok, reason)

    def test_old_post_date_still_rejected_next_to_founding_year(self):
        text = "Offre d'emploi. Publié: Mon, 19 Feb 2024 08:00:00 GMT. Entreprise créée en 2016." + LONG
        ok, reason = filter_post("Offre d'emploi Digital Manager", text, "StarTimes", today=TODAY)
        self.assertEqual((ok, reason), (False, "annonce datée d'une année passée"))

    def test_video_sources_rejected(self):
        text = "SANLAM ALLIANZ Cameroun recrute deux stagiaires RH à Douala." + LONG
        for url, platform in [
            ("https://www.tiktok.com/@user/video/7400000000000", "FACEBOOK"),
            ("https://vm.tiktok.com/ZMabcdef/", ""),
            ("https://www.facebook.com/reel/1234567890", "FACEBOOK"),
            ("https://fb.watch/abc123/", "FACEBOOK"),
            ("https://www.instagram.com/reel/C12345/", ""),
            ("https://www.youtube.com/shorts/dQw4w9WgXcQ", ""),
            ("https://example.com/post", "TIKTOK"),
        ]:
            with self.subTest(url=url, platform=platform):
                ok, reason = filter_post(
                    "Recrutement stagiaire",
                    text,
                    "SANLAM ALLIANZ",
                    today=TODAY,
                    source_url=url,
                    platform=platform,
                )
                self.assertEqual((ok, reason), (False, "source vidéo non vérifiable"))

    def test_directory_pages_rejected(self):
        text = "Offres d'emploi et de stage chez CECAW FINANCE Cameroun à Douala." + LONG
        for title, url in [
            ("Offres d'emplois et recrutement chez CECAW FINANCE", "https://cameroun.minajobs.net/stages-emplois-a/cecaw/780"),
            ("HORUS INVESTMENT CAPITAL Cameroun recrute : offres d'emploi", "https://cm.minajobs.net/entreprises/horus"),
            ("05 Stagiaires Commerciaux", "https://cm.minajobs.net/entreprises/dexxys-cameroun-s-a-r-l"),
        ]:
            with self.subTest(url=url):
                ok, reason = filter_post(title, text, "Entreprise", today=TODAY, source_url=url)
                self.assertEqual((ok, reason), (False, "page annuaire d'entreprise (pas une offre individuelle)"))

    def test_foreign_and_paid_training_and_spontaneous_tutorials_rejected(self):
        self.assertEqual(
            filter_post("ICT Intern", "Based in Kuala Lumpur, Malaysia, Bahasa Malaysia required." + LONG, "Maxis", today=TODAY),
            (False, "hors Cameroun"),
        )
        self.assertEqual(
            filter_post("Stage comptable", "Cabinet basé à Sabtoana, Ouagadougou, Burkina Faso." + LONG, "CimeUp", today=TODAY),
            (False, "hors Cameroun"),
        )
        self.assertEqual(
            filter_post("Stage encadré", "Internship training with registration fees required." + LONG, "T-PAT", today=TODAY),
            (False, "formation payante"),
        )
        self.assertEqual(
            filter_post("Comment déposer une candidature spontanée chez AFG", "Abonnez-vous ! Voici comment déposer une candidature spontanée." + LONG, "AFG", today=TODAY),
            (False, "post personnel ou bruit"),
        )


if __name__ == "__main__":
    unittest.main()
