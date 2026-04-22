"""add latitude and longitude to carparks

Revision ID: 004
Revises: 003
Create Date: 2026-03-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "004"
down_revision: Union[str, None] = "003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("carparks", sa.Column("latitude", sa.Float, nullable=True))
    op.add_column("carparks", sa.Column("longitude", sa.Float, nullable=True))


def downgrade() -> None:
    op.drop_column("carparks", "longitude")
    op.drop_column("carparks", "latitude")
