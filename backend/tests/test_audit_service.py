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

    fake_db.auditlog.create.assert_awaited_once_with(
        data={
            "userId": "user-1",
            "action": "creation",
            "entite": "CreditApplication",
            "entiteId": "app-1",
            "donneesAvant": None,
            "donneesApres": {"clientId": "client-1"},
        }
    )
