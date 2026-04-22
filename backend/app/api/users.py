from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models import Carpark, User, UserFavourite
from app.schemas import (
    CarparkInfoOut,
    FavouriteAdd,
    PreferencesUpdate,
    UserResponse,
)

router = APIRouter(prefix="/users", tags=["users"])

CurrentUser = Annotated[User, Depends(get_current_user)]
DB = Annotated[Session, Depends(get_db)]


@router.get("/me", response_model=UserResponse)
def get_me(current_user: CurrentUser):
    return current_user


@router.get("/me/preferences", response_model=UserResponse)
def get_preferences(current_user: CurrentUser):
    return current_user


@router.put("/me/preferences", response_model=UserResponse)
def update_preferences(body: PreferencesUpdate, current_user: CurrentUser, db: DB):
    current_user.price_weight = body.price_weight
    current_user.proximity_weight = body.proximity_weight
    current_user.type_weight = body.type_weight
    if body.preferred_search_params is not None:
        current_user.preferred_search_params = body.preferred_search_params.model_dump(exclude_none=True)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/me/favourites", response_model=list[CarparkInfoOut])
def get_favourites(current_user: CurrentUser, db: DB):
    favourites = (
        db.query(Carpark)
        .join(UserFavourite, UserFavourite.carpark_number == Carpark.carpark_number)
        .filter(UserFavourite.user_id == current_user.id)
        .all()
    )
    return favourites


@router.post("/me/favourites", status_code=status.HTTP_201_CREATED)
def add_favourite(body: FavouriteAdd, current_user: CurrentUser, db: DB):
    carpark = db.query(Carpark).filter(Carpark.carpark_number == body.carpark_number).first()
    if not carpark:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Carpark not found")

    existing = (
        db.query(UserFavourite)
        .filter(UserFavourite.user_id == current_user.id, UserFavourite.carpark_number == body.carpark_number)
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Carpark already in favourites")

    favourite = UserFavourite(user_id=current_user.id, carpark_number=body.carpark_number)
    db.add(favourite)
    db.commit()
    return {"message": "Added to favourites"}


@router.delete("/me/favourites/{carpark_number}", status_code=status.HTTP_200_OK)
def remove_favourite(carpark_number: str, current_user: CurrentUser, db: DB):
    favourite = (
        db.query(UserFavourite)
        .filter(UserFavourite.user_id == current_user.id, UserFavourite.carpark_number == carpark_number)
        .first()
    )
    if not favourite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Carpark not in favourites")

    db.delete(favourite)
    db.commit()
    return {"message": "Removed from favourites"}
