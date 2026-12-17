"""Proves de l'esquema Pydantic i dels passos sense IA dels fills. Executeu: python -m unittest -v (des d'aquesta carpeta)."""
import unittest

from pydantic import ValidationError

from embat_fill import Informe, neteja_correu, zona_de_llista_tancada

ZONES = [{"_id": "moll-costa", "name": "Moll de Costa"}, {"_id": "moll-reus", "name": "Moll de Reus"}, {"_id": "ponts-petxina", "name": "Ponts Petxina"}]


class Esquema(unittest.TestCase):
    def test_minim_i_complet(self):
        self.assertEqual(Informe(description="Arbre caigut").cos(), {"confidence": 0.5, "rawText": "", "sources": [], "description": "Arbre caigut", "title": "", "danger": False, "blocks": False, "place": "", "params": {}})
        i = Informe(description="Arbre caigut", impact="arbre", severity=4, zoneId="moll-costa", channel="telefon", receivedAt="2026-12-17T09:30:00+01:00", sources=["trucada:1"], econ={"type": "danys"})
        self.assertEqual(i.cos()["receivedAt"], "2026-12-17T09:30:00+01:00")

    def test_la_barrera_rebutja(self):
        for dolent in [{"description": "ok"}, {"description": "Arbre", "impact": "ovni"}, {"description": "Arbre", "severity": 6}, {"description": "Arbre", "lat": 10},
                       {"description": "Arbre", "occurredAt": "2026-12-17T09:30:00"}, {"description": "Arbre", "zona": "moll-costa"}, {"description": "Arbre", "channel": "fax"}]:
            with self.assertRaises(ValidationError, msg=dolent):
                Informe.model_validate(dolent)


class PassosSenseIA(unittest.TestCase):
    def test_neteja_correu(self):
        c = "RV: Fwd: Arbre caigut al Moll de Costa\n\nHi ha un pi al mig del pas.\n\n-----Original Message-----\nDe: algu@exemple.cat\n> text antic"
        self.assertEqual(neteja_correu(c), "Arbre caigut al Moll de Costa\n\nHi ha un pi al mig del pas.")

    def test_zona_de_llista_tancada(self):
        self.assertEqual(zona_de_llista_tancada("Aigua als ponts petxina", ZONES), "ponts-petxina")
        self.assertEqual(zona_de_llista_tancada("Un arbre al MOLL DE COSTA", ZONES), "moll-costa")
        self.assertIsNone(zona_de_llista_tancada("Hi ha aigua per tot arreu", ZONES))


if __name__ == "__main__":
    unittest.main()
