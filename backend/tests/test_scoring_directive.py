import pytest

from app.services.scoring_directive import (
    ScoringDirective,
    apply_directive,
    directive_for_reanalysis,
    parse_directive,
    prompt_for_reanalysis,
)


@pytest.mark.parametrize(
    "prompt,expected",
    [
        ("score les 10 premiers enregistrements", ScoringDirective(limit=10, offset=0)),
        ("les 5 premières lignes", ScoringDirective(limit=5, offset=0)),
        ("analyse les 100 premières lignes", ScoringDirective(limit=100, offset=0)),
        ("score les 100 premiers clients", ScoringDirective(limit=100, offset=0)),
        ("score first 3 records", ScoringDirective(limit=3, offset=0)),
        ("top 20", ScoringDirective(limit=20, offset=0)),
        ("scorer les lignes 5 à 20", ScoringDirective(offset=4, limit=16)),
        ("uniquement les lignes 50 à 150", ScoringDirective(offset=49, limit=101)),
        ("enregistrements 5-20", ScoringDirective(offset=4, limit=16)),
        ("rows 5 to 20", ScoringDirective(offset=4, limit=16)),
        ("un échantillon de 30 clients", ScoringDirective(sample=30)),
        ("prends un échantillon de 200", ScoringDirective(sample=200)),
        ("sample of 15", ScoringDirective(sample=15)),
        ("50 au hasard", ScoringDirective(sample=50)),
        ("à partir de la ligne 100", ScoringDirective(offset=99)),
        ("score tout le fichier", ScoringDirective()),
        ("tout le fichier", ScoringDirective()),
        ("analyse le fichier", ScoringDirective()),
        ("", ScoringDirective()),
        (None, ScoringDirective()),
    ],
)
def test_parse_directive(prompt, expected):
    assert parse_directive(prompt) == expected


def test_range_prioritaire_sur_premiers():
    # Une plage explicite l'emporte sur un "N premiers" présent dans la même phrase.
    assert parse_directive("les 10 premiers, en fait les lignes 5 à 8") == ScoringDirective(
        offset=4, limit=4
    )


def test_apply_directive_first_n():
    items = list(range(100))
    assert apply_directive(items, ScoringDirective(limit=10, offset=0)) == list(range(10))


def test_apply_directive_range():
    items = list(range(100))
    assert apply_directive(items, ScoringDirective(offset=4, limit=16)) == list(range(4, 20))


def test_apply_directive_full_returns_all():
    items = list(range(50))
    assert apply_directive(items, ScoringDirective()) == items


def test_apply_directive_sample_size_and_subset():
    items = list(range(100))
    out = apply_directive(items, ScoringDirective(sample=10))
    assert len(out) == 10
    assert set(out).issubset(set(items))


def test_apply_directive_limit_larger_than_list():
    items = list(range(3))
    assert apply_directive(items, ScoringDirective(limit=10, offset=0)) == items


def test_reanalysis_keeps_partial_directive_from_original_prompt():
    original_prompt = "analyse les 100 premières lignes"
    assert directive_for_reanalysis(original_prompt) == ScoringDirective(limit=100, offset=0)


def test_full_reanalysis_ignores_original_directive():
    original_prompt = "analyse les 100 premières lignes"
    assert directive_for_reanalysis(original_prompt, full=True) == ScoringDirective()


def test_reanalysis_new_prompt_directive_overrides_original_prompt():
    original_prompt = "analyse les 100 premières lignes"
    new_prompt = "réanalyse uniquement les lignes 50 à 150"
    assert directive_for_reanalysis(original_prompt, new_prompt=new_prompt) == ScoringDirective(
        offset=49, limit=101
    )
    assert prompt_for_reanalysis(original_prompt, new_prompt=new_prompt) == new_prompt


def test_reanalysis_without_new_directive_keeps_original_prompt():
    original_prompt = "analyse les 100 premières lignes"
    new_prompt = "réanalyse le fichier"
    assert directive_for_reanalysis(original_prompt, new_prompt=new_prompt) == ScoringDirective(
        limit=100, offset=0
    )
    assert prompt_for_reanalysis(original_prompt, new_prompt=new_prompt) == original_prompt
