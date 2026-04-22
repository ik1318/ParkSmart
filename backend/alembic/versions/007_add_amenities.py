"""add_amenities

Revision ID: 007
Revises: 006
Create Date: 2026-04-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2

revision: str = "007"
down_revision: Union[str, None] = "006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "amenities",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("category", sa.String(50), nullable=False),  # e.g. hawker, mall, park, mrt, school
        sa.Column("latitude", sa.Float, nullable=False),
        sa.Column("longitude", sa.Float, nullable=False),
        sa.Column("location", geoalchemy2.types.Geometry(
            geometry_type="POINT", srid=4326,
            from_text="ST_GeomFromEWKT", name="geometry",
            spatial_index=True
        ), nullable=False),
        sa.Column("address", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_amenities_category", "amenities", ["category"])


def downgrade() -> None:
    op.drop_index("idx_amenities_category", table_name="amenities")
    op.drop_table("amenities")

