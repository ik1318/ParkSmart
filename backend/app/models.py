from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, ForeignKey,\
    Index, Integer, Text, UniqueConstraint, VARCHAR
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

import uuid
from datetime import datetime

from geoalchemy2 import Geometry
from typing import Any

from app.database import Base


class Carpark(Base):
    __tablename__ = "carparks"

    id: Mapped[int] = mapped_column(primary_key=True)
    carpark_number: Mapped[str] = mapped_column(Text, unique=True, index=True)
    address: Mapped[str | None] = mapped_column(Text)
    x_coord: Mapped[float | None] = mapped_column(Float)
    y_coord: Mapped[float | None] = mapped_column(Float)
    car_park_type: Mapped[str | None] = mapped_column(Text)
    type_of_parking_system: Mapped[str | None] = mapped_column(Text)
    short_term_parking: Mapped[str | None] = mapped_column(Text)
    free_parking: Mapped[str | None] = mapped_column(Text)
    night_parking: Mapped[bool | None] = mapped_column(Boolean)
    car_park_decks: Mapped[int | None] = mapped_column(Integer)
    gantry_height: Mapped[float | None] = mapped_column(Float)
    car_park_basement: Mapped[bool | None] = mapped_column(Boolean)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    location: Mapped[Any] = mapped_column(
        Geometry(geometry_type='POINT', srid=4326),
                 nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class CarparkAvailability(Base):
    __tablename__ = "carpark_availability"
    __table_args__ = (
        Index("idx_carpark_time", "carpark_number", "timestamp"),
        Index("idx_timestamp", "timestamp"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    carpark_number: Mapped[str] = mapped_column(Text, nullable=True)
    update_datetime: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lot_type: Mapped[str] = mapped_column(Text)
    total_lots: Mapped[int] = mapped_column(Integer)
    lots_available: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class CollectionLog(Base):
    __tablename__ = "collection_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    collection_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
    records_inserted: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(Text)
    error_message: Mapped[str | None] = mapped_column(Text)
    duration_ms: Mapped[int | None] = mapped_column(Integer)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "ROUND(CAST(price_weight + proximity_weight + type_weight AS NUMERIC), 2) = 1.00",
            name="ck_weights_sum_to_one",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(VARCHAR(255), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    display_name: Mapped[str | None] = mapped_column(VARCHAR(100), nullable=True)
    price_weight: Mapped[float] = mapped_column(Float, nullable=False, default=0.33)
    proximity_weight: Mapped[float] = mapped_column(Float, nullable=False, default=0.33)
    type_weight: Mapped[float] = mapped_column(Float, nullable=False, default=0.34)
    preferred_search_params: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)

    favourites: Mapped[list["UserFavourite"]] = relationship("UserFavourite", back_populates="user", cascade="all, delete-orphan")


class UserFavourite(Base):
    __tablename__ = "user_favourites"
    __table_args__ = (
        UniqueConstraint("user_id", "carpark_number", name="uq_user_carpark"),
        Index("ix_user_favourites_user_id", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    carpark_number: Mapped[str] = mapped_column(VARCHAR(20), ForeignKey("carparks.carpark_number", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)

    user: Mapped["User"] = relationship("User", back_populates="favourites")
    carpark: Mapped["Carpark"] = relationship("Carpark")


class Amenity(Base):
    """Point of interest stored with PostGIS geometry for spatial queries."""
    __tablename__ = "amenities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(VARCHAR(50), nullable=False)  # hawker | park | mall | mrt | supermarket
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    location: Mapped[Any] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326),
        nullable=False,
    )
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
