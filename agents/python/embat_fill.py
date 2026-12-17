"""
Base per als fills (agents d'IA) d'Embat, en Python.

- `Informe`: l'esquema comú en Pydantic v2. És el mirall de `src/lib/schemas.ts` (ingestSchema):
  Excel de Puertos del Estado (blocs 1, 2, 4 i 6) + camps de control. Si en canvieu un, canvieu l'altre
  (el test `tests/modul-ia.test.mts` comprova que tenen els mateixos camps).
- `neteja_correu` i `zona_de_llista_tancada`: passos del FILL CORREU i del FILL TRUCADA que no necessiten IA.
- `envia_amb_barrera`: el recorregut de la barrera de protecció. Si l'informe no és vàlid, torna al fill
  amb els errors com a màxim 2 vegades; si continua fallant, Embat el passa al SAC.

El model d'IA (transcripció de trucades, extracció de camps) va a la funció `extreu` que passeu a
`envia_amb_barrera`. Aquí no n'hi ha cap: només hi ha l'estructura.

Requisits: Python 3.10 o més i `pip install pydantic>=2`.
"""
from __future__ import annotations

import json
import re
import unicodedata
import urllib.error
import urllib.request
from typing import Annotated, Any, Callable, Literal, Optional

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError

MAX_REINTENTS = 2  # com MAX_RETRIES a src/lib/pare-rules.ts

Impacte = Literal["inundacio", "arbre", "via", "ferrocarril", "edifici", "electric", "mobiliari", "moll", "fauna", "persones", "contaminacio", "altres"]
Fenomen = Literal["vent", "onatge", "pluja", "calamarsa", "temperatura", "nivell_mar", "corrents", "boira"]
TipusEconomic = Literal["cap", "danys", "interrupcio", "sobrecost", "mixt"]
Canal = Literal["telefon", "correu", "web"]
Severitat = Literal[1, 2, 3, 4, 5]
Text40 = Annotated[str, Field(max_length=40)]
Text60 = Annotated[str, Field(max_length=60)]
Text200 = Annotated[str, Field(max_length=200)]


class ImpacteEconomic(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: TipusEconomic
    cost: Optional[float] = Field(default=None, ge=0)


class Informe(BaseModel):
    """Un informe descriu un sol impacte. Si el fill no sap una dada, la deixa buida: el pare o el SAC la completen."""

    # El servidor ignora els camps desconeguts; aquí es rebutgen per detectar errors d'escriptura (p. ex. «zona»).
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # Camps de control
    externalId: Optional[str] = Field(default=None, min_length=1, max_length=120, description="Identificador propi. Repetiu-lo als reintents.")
    documentId: Optional[str] = Field(default=None, max_length=60)
    agent: Optional[str] = Field(default=None, max_length=80)
    channel: Optional[Canal] = Field(default=None, description="Per on va arribar l'avís original")
    receivedAt: Optional[AwareDatetime] = Field(default=None, description="Hora de recepció, amb fus horari")
    confidence: float = Field(default=0.5, ge=0, le=1)
    rawText: str = Field(default="", max_length=20000, description="Transcripció o correu net")
    sources: list[Text200] = Field(default_factory=list, max_length=20, description="Id del correu, adjunts, id de la trucada...")
    # Blocs 1 i 4: impacte observat
    description: str = Field(min_length=3, max_length=2000)
    title: str = Field(default="", max_length=120)
    impact: Optional[Impacte] = None
    severity: Optional[Severitat] = None
    danger: bool = False
    blocks: bool = False
    zoneId: Optional[str] = Field(default=None, max_length=60, description="De la llista tancada de /api/v1/cataleg")
    lat: Optional[float] = Field(default=None, ge=40.9, le=41.3)
    lon: Optional[float] = Field(default=None, ge=1, le=1.5)
    place: str = Field(default="", max_length=160)
    occurredAt: Optional[AwareDatetime] = None
    econ: Optional[ImpacteEconomic] = None
    # Bloc 2: el que diu el text (el pare hi afegeix les mesures de fonts fixes)
    phenomenon: Optional[Fenomen] = None
    params: dict[Text40, Text60] = Field(default_factory=dict)

    def cos(self) -> dict[str, Any]:
        return self.model_dump(mode="json", exclude_none=True)


# ---------------------------------------------------------------- Passos sense IA dels fills
_CITA = re.compile(r"^(>|-{2,}\s*(original message|mensaje original|missatge original)|(de|from|enviado|sent|enviat|para|to|asunto|subject|assumpte):\s)", re.I)


def neteja_correu(text: str) -> str:
    """FILL CORREU: treu les línies citades i les capçaleres dels reenviaments, i els «RV:», «Fwd:»..."""
    linies = []
    for l in text.splitlines():
        if _CITA.match(l.strip()):
            continue
        linies.append(re.sub(r"^\s*((rv|re|fw|fwd|tr)\s*:\s*)+", "", l, flags=re.I))
    return re.sub(r"\n{3,}", "\n\n", "\n".join(linies)).strip()


def _pla(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", t.lower()).encode("ascii", "ignore").decode()).strip()


def zona_de_llista_tancada(text: str, zones: list[dict[str, Any]]) -> Optional[str]:
    """FILL TRUCADA i CORREU: ubicació -> zona de la llista tancada (GET /api/v1/cataleg). Si no és clara, None."""
    t = f" {_pla(text)} "
    trobades = [z for z in zones if f" {_pla(z['name'])} " in t]
    if len(trobades) == 1:
        return trobades[0]["_id"]
    # Noms llargs primer: «Moll de Costa» abans que «Costa»
    trobades.sort(key=lambda z: len(z["name"]), reverse=True)
    return trobades[0]["_id"] if trobades and len(trobades[0]["name"]) > len(trobades[1]["name"]) else None


# ---------------------------------------------------------------- Barrera de protecció
def _crida(base: str, clau: str, metode: str, ruta: str, cos: Any = None) -> tuple[int, Any]:
    req = urllib.request.Request(f"{base.rstrip('/')}/api/v1{ruta}", method=metode, data=None if cos is None else json.dumps(cos).encode(),
                                 headers={"authorization": f"Bearer {clau}", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def errors_pydantic(e: ValidationError) -> list[dict[str, str]]:
    return [{"path": ".".join(str(p) for p in x["loc"]), "message": x["msg"]} for x in e.errors()]


def envia_amb_barrera(base: str, clau: str, extreu: Callable[[Optional[list[dict[str, str]]]], dict[str, Any]]) -> dict[str, Any]:
    """
    `extreu(errors)` és el fill: retorna el diccionari de l'informe. La primera vegada `errors` és None; si la barrera
    el torna, hi rep la llista d'errors per corregir-se (p. ex., passant-los al model d'IA).
    Cada intent s'envia a Embat, que és qui compta els intents i, al tercer error, el passa al SAC.
    """
    errors: Optional[list[dict[str, str]]] = None
    for _ in range(MAX_REINTENTS + 1):
        dades = extreu(errors)
        try:
            Informe.model_validate(dades)
        except ValidationError as e:  # avís local; el que compta és la resposta del servidor
            errors = errors_pydantic(e)
        status, r = _crida(base, clau, "POST", "/informes", dades)
        if status in (200, 201, 202):
            return r  # r["decision"]: "nou", "fusiona" o "revisar"; r.get("sac"): l'ha de revisar el SAC
        if status != 422:
            raise RuntimeError(f"Embat ha respost {status}: {r}")
        errors = r.get("issues", [])
    raise RuntimeError("La barrera no ha acceptat l'informe ni l'ha passat al SAC: comproveu que repetiu el mateix externalId")


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 4:
        print("Ús: python embat_fill.py http://localhost:3000 embat_CLAU correu.txt")
        sys.exit(1)
    base, clau, fitxer = sys.argv[1:4]
    text = neteja_correu(open(fitxer, encoding="utf-8").read())
    _, cataleg = _crida(base, clau, "GET", "/cataleg")
    zona = zona_de_llista_tancada(text, cataleg["zones"])

    def extreu(errors: Optional[list[dict[str, str]]]) -> dict[str, Any]:
        # Aquí aniria el model d'IA. Sense model, només s'envia el que se sap segur.
        return {"externalId": f"fitxer-{abs(hash(text)) % 10**8}", "agent": "Fill de correu (exemple)", "channel": "correu", "confidence": 0.3,
                "rawText": text[:20000], "description": text.strip().split("\n")[0][:300] or "(sense text)", **({"zoneId": zona} if zona else {}), "sources": [f"fitxer:{fitxer}"]}

    print(json.dumps(envia_amb_barrera(base, clau, extreu), ensure_ascii=False, indent=2))
