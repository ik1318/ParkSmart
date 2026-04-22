"""add_postgis

Revision ID: 006
Revises: 005
Create Date: 2026-03-25 03:10:12.471535
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2

revision: str = '006'
down_revision: Union[str, None] = '005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. ADD THESE LINES MANUALLY AT THE VERY TOP
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis CASCADE")
    op.add_column('carparks',
                  sa.Column('location',
                  geoalchemy2.types.Geometry(geometry_type='POINT', srid=4326,
                  from_text='ST_GeomFromEWKT', name='geometry'),
                  nullable=False)
                  )


def downgrade() -> None:
    op.execute("DROP EXTENSION IF EXISTS postgis")
    op.drop_column('carparks', 'location')
