import pytest

from app.services.audit_service import AuditService


@pytest.mark.asyncio
async def test_log_ecrit_une_entree_audit_log(mocker):
    fake_db = mocker.Mock()
    fake_db.auditlog.create = mocker.AsyncMock()

    service = AuditService(fake_db)
    await service.log(
        user_id="user-1",
        action="creation",
        entite="CreditApplication",
        entite_id="app-1",
        donnees_apres={"clientId": "client-1"},
    )

    fake_db.auditlog.create.assert_awaited_once()
    _, kwargs = fake_db.auditlog.create.call_args
    data = kwargs["data"]
    assert data["userId"] == "user-1"
    assert data["action"] == "creation"
    assert data["entite"] == "CreditApplication"
    assert data["entiteId"] == "app-1"
    assert "donneesAvant" not in data
    assert data["donneesApres"] is not None


@pytest.mark.asyncio
async def test_log_omet_les_cles_json_absentes(mocker):
    """Régression : Prisma Client Python rejette une valeur None explicite sur
    un champ Json? optionnel ("A value is required but not set") — vérifie
    que les clés donneesAvant/donneesApres sont bien omises quand non fournies."""
    fake_db = mocker.Mock()
    fake_db.auditlog.create = mocker.AsyncMock()

    service = AuditService(fake_db)
    await service.log(
        user_id="user-1",
        action="creation",
        entite="Profile",
        entite_id="profile-1",
    )

    _, kwargs = fake_db.auditlog.create.call_args
    data = kwargs["data"]
    assert "donneesAvant" not in data
    assert "donneesApres" not in data
