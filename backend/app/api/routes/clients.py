from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_profile
from app.db import db
from app.schemas.client import ClientOut
from prisma.models import Profile

router = APIRouter()


@router.get("", response_model=list[ClientOut])
async def list_clients(
    profile: Profile = Depends(get_current_profile),
    skip: int = 0,
    take: int = 50,
) -> list[ClientOut]:
    clients = await db.client.find_many(
        where={"institutionId": profile.institutionId},
        skip=skip,
        take=take,
        order={"createdAt": "desc"},
    )
    return [ClientOut.model_validate(c) for c in clients]


@router.get("/{client_id}", response_model=ClientOut)
async def get_client(client_id: str, profile: Profile = Depends(get_current_profile)) -> ClientOut:
    client = await db.client.find_unique(where={"id": client_id})
    if client is None or client.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client introuvable")
    return ClientOut.model_validate(client)
