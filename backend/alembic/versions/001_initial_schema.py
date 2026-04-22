"""initial schema

Revision ID: 001
Revises:
Create Date: 2026-03-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "carparks",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("carpark_number", sa.String(20), unique=True, nullable=False),
        sa.Column("address", sa.Text),
        sa.Column("x_coord", sa.Float),
        sa.Column("y_coord", sa.Float),
        sa.Column("car_park_type", sa.String(50)),
        sa.Column("type_of_parking_system", sa.String(50)),
        sa.Column("short_term_parking", sa.String(50)),
        sa.Column("free_parking", sa.String(100)),
        sa.Column("night_parking", sa.Boolean),
        sa.Column("car_park_decks", sa.Integer),
        sa.Column("gantry_height", sa.Float),
        sa.Column("car_park_basement", sa.Boolean),
        sa.Column("created_at", sa.DateTime, server_default=sa.func.now()),
    )
    op.create_index("idx_carparks_number", "carparks", ["carpark_number"])

    op.create_table(
        "carpark_availability",
        sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=True),
        sa.Column("carpark_number", sa.String(20), nullable=True),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("update_datetime", sa.DateTime),
        sa.Column("lot_type", sa.String(1), nullable=False),
        sa.Column("total_lots", sa.Integer, nullable=False),
        sa.Column("lots_available", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime, server_default=sa.func.now()),
    )
    op.create_index(
        "idx_carpark_time", "carpark_availability", ["carpark_number", "timestamp"]
    )
    op.create_index("idx_timestamp", "carpark_availability", ["timestamp"])

    op.create_table(
        "collection_logs",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("collection_time", sa.DateTime, server_default=sa.func.now()),
        sa.Column("records_inserted", sa.Integer, default=0),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("error_message", sa.Text),
        sa.Column("duration_ms", sa.Integer),
    )


def downgrade() -> None:
    op.drop_table("collection_logs")
    op.drop_table("carpark_availability")
    op.drop_table("carparks")
