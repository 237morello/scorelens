"""Parsing déterministe des directives de scoring depuis le prompt utilisateur.

Permet à une instruction en langage naturel — « score les 10 premiers
enregistrements », « lignes 5 à 20 », « un échantillon de 30 » — de piloter
précisément QUELS dossiers d'un import sont scorés, sans passer par le LLM :
on veut être exact et testable, pas approximatif. L'unité est le dossier client
(un groupe après regroupement par customer_id), pas la ligne mensuelle brute.

Les nombres sont attendus en chiffres (« 10 »), pas en toutes lettres — choix
volontaire pour rester déterministe. « tout / all » ⇒ aucune directive (scorer tout).
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_UNIT = r"(?:lignes?|enregistrements?|dossiers?|clients?|rows?|records?)"
_SCOPE_PREFIX = r"(?:uniquement|seulement|juste|prends?|analyse[rz]?|score[rz]?|scoring\s+de|sur)?\s*"

# Plage explicite : "lignes 5 à 20", "enregistrements 5-20", "rows 5 to 20".
_RANGE_RE = re.compile(
    rf"{_SCOPE_PREFIX}{_UNIT}\s*(\d+)\s*(?:à|au|-|–|to|jusqu['’]?\s*(?:à|au))\s*(\d+)",
    re.IGNORECASE,
)
# N premiers : "10 premiers", "les 10 premières lignes", "first 10", "top 10".
_FIRST_RE = re.compile(
    rf"{_SCOPE_PREFIX}(?:les?\s+)?(\d+)\s+premi(?:ers?|ères?|er|ere)"
    r"|premi(?:ers?|ères?)\s+(\d+)"
    r"|first\s+(\d+)"
    r"|top\s+(\d+)",
    re.IGNORECASE,
)
# Échantillon : "échantillon de 30", "sample of 30", "30 au hasard / aléatoires".
_SAMPLE_RE = re.compile(
    rf"{_SCOPE_PREFIX}(?:un\s+)?[ée]chantillon\s+(?:de\s+|d['’])?(\d+)"
    r"|sample\s+of\s+(\d+)"
    r"|(\d+)\s+(?:au\s+hasard|al[ée]atoires?|random)",
    re.IGNORECASE,
)
# À partir de : "à partir de la ligne 5", "from row 5".
_FROM_RE = re.compile(
    rf"(?:à\s+partir\s+(?:de\s+)?(?:la\s+)?{_UNIT}?\s*|from\s+(?:row\s+)?)(\d+)",
    re.IGNORECASE,
)
_FULL_RE = re.compile(
    r"\b(?:tout|toute|tous|int[ée]gralit[ée]|complet|full|all)\b.*\b(?:fichier|dossiers?|clients?|file|rows?)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ScoringDirective:
    """Sous-ensemble de dossiers à scorer. Champs à None = pas de contrainte."""

    limit: int | None = None
    offset: int | None = None
    sample: int | None = None

    @property
    def is_full(self) -> bool:
        return self.limit is None and self.offset is None and self.sample is None


def _first_int(groups: tuple[str | None, ...]) -> int | None:
    for g in groups:
        if g:
            return int(g)
    return None


def parse_directive(prompt: str | None) -> ScoringDirective:
    """Extrait une directive de scoring d'un prompt. Priorité : plage > N premiers
    > échantillon > à-partir-de. Retourne une directive « pleine » si rien ne matche."""
    if not prompt:
        return ScoringDirective()
    text = prompt.strip()

    if _FULL_RE.search(text):
        return ScoringDirective()

    m = _RANGE_RE.search(text)
    if m:
        start, end = int(m.group(1)), int(m.group(2))
        if start >= 1 and end >= start:
            return ScoringDirective(offset=start - 1, limit=end - start + 1)

    m = _FIRST_RE.search(text)
    if m:
        n = _first_int(m.groups())
        if n and n >= 1:
            return ScoringDirective(limit=n, offset=0)

    m = _SAMPLE_RE.search(text)
    if m:
        n = _first_int(m.groups())
        if n and n >= 1:
            return ScoringDirective(sample=n)

    m = _FROM_RE.search(text)
    if m:
        start = int(m.group(1))
        if start >= 1:
            return ScoringDirective(offset=start - 1)

    return ScoringDirective()


def has_scoring_directive(prompt: str | None) -> bool:
    """Indique si un prompt contient une directive explicite de périmètre."""
    if not prompt:
        return False
    text = prompt.strip()
    return any(
        regex.search(text)
        for regex in (_FULL_RE, _RANGE_RE, _FIRST_RE, _SAMPLE_RE, _FROM_RE)
    )


def prompt_for_reanalysis(
    original_prompt: str | None,
    new_prompt: str | None = None,
    full: bool = False,
) -> str | None:
    """Prompt à persister pour le nouvel import de réanalyse."""
    if full:
        return new_prompt if new_prompt and has_scoring_directive(new_prompt) else None
    if new_prompt and has_scoring_directive(new_prompt):
        return new_prompt
    return original_prompt


def directive_for_reanalysis(
    prompt: str | None,
    full: bool = False,
    new_prompt: str | None = None,
) -> ScoringDirective:
    """Directive à appliquer lors d'une réanalyse du même fichier.

    Par défaut, une réanalyse conserve le périmètre demandé au premier import.
    `full=True` correspond au bouton "Scorer tout le fichier" et ignore ce périmètre.
    Si le chat fournit une nouvelle directive explicite, elle remplace celle
    d'origine pour ce nouvel import uniquement.
    """
    if full:
        return ScoringDirective()
    if new_prompt and has_scoring_directive(new_prompt):
        return parse_directive(new_prompt)
    return parse_directive(prompt)


def apply_directive(items: list, directive: ScoringDirective) -> list:
    """Applique la directive à la liste de dossiers (groupes). L'échantillon est
    aléatoire mais reproductible par appel (pas de seed fixe : chaque run rejoué
    peut différer, comportement attendu pour un échantillon)."""
    if directive.sample is not None:
        import random

        k = min(directive.sample, len(items))
        return random.sample(items, k)

    result = items
    if directive.offset:
        result = result[directive.offset :]
    if directive.limit is not None:
        result = result[: directive.limit]
    return result
