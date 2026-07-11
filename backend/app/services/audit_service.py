"""Traçabilité — écrit une entrée AuditLog à chaque création/modification de
CreditApplication, Score, ou changement de statut (cf. règle non négociable #1 de CLAUDE.md).
"""

from typing import Any

from prisma import Prisma


class AuditService:
    def __init__(self, db: Prisma) -> None:
        self._db = db

    async def log(
        self,
        *,
        user_id: str,
        action: str,
        entite: str,
        entite_id: str,
        donnees_avant: dict[str, Any] | None = None,
        donnees_apres: dict[str, Any] | None = None,
    ) -> None:
        await self._db.auditlog.create(
            data={
                "userId": user_id,
                "action": action,
                "entite": entite,
                "entiteId": entite_id,
                "donneesAvant": donnees_avant,
                "donneesApres": donnees_apres,
            }
        )
