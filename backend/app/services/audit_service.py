"""Traçabilité — écrit une entrée AuditLog à chaque création/modification de
CreditApplication, Score, ou changement de statut (cf. règle non négociable #1 de CLAUDE.md).
"""

import json
from typing import Any

from prisma import Json, Prisma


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
        # Prisma Python rejette None explicite sur un champ Json? — on n'inclut
        # la clé que si une valeur est fournie, et on la sérialise via Json().
        data: dict[str, Any] = {
            "userId": user_id,
            "action": action,
            "entite": entite,
            "entiteId": entite_id,
        }
        if donnees_avant is not None:
            data["donneesAvant"] = Json(_to_jsonable(donnees_avant))
        if donnees_apres is not None:
            data["donneesApres"] = Json(_to_jsonable(donnees_apres))

        await self._db.auditlog.create(data=data)


def _to_jsonable(value: Any) -> Any:
    """Convertit récursivement les valeurs non-JSON (datetime, etc.) en primitives."""
    return json.loads(json.dumps(value, default=str))
