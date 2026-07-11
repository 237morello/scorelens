from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_profile
from app.db import db
from app.schemas.score import ScoreOut
from prisma.models import Profile

router = APIRouter()


@router.get("/{application_id}", response_model=ScoreOut)
async def get_score(application_id: str, profile: Profile = Depends(get_current_profile)) -> ScoreOut:
    score = await db.score.find_unique(
        where={"applicationId": application_id},
        include={"explanation": True, "application": True},
    )
    if score is None or score.application.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Score introuvable")
    return ScoreOut.model_validate(score)
