"""add users and user_favourites tables

Revision ID: 005
Revises: 004
Create Date: 2026-03-16
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "005"
down_revision: Union[str, None] = "004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("email", sa.VARCHAR(255), nullable=False, unique=True),
        sa.Column("hashed_password", sa.VARCHAR(255), nullable=False),
        sa.Column("display_name", sa.VARCHAR(100), nullable=True),
        sa.Column("price_weight", sa.Float, nullable=False, server_default="0.33"),
        sa.Column("proximity_weight", sa.Float, nullable=False, server_default="0.33"),
        sa.Column("type_weight", sa.Float, nullable=False, server_default="0.34"),
        sa.Column("preferred_search_params", JSONB, nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "ROUND(CAST(price_weight + proximity_weight + type_weight AS NUMERIC), 2) = 1.00",
            name="ck_weights_sum_to_one",
        ),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "user_favourites",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("carpark_number", sa.VARCHAR(20), sa.ForeignKey("carparks.carpark_number", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("user_id", "carpark_number", name="uq_user_carpark"),
    )
    op.create_index("ix_user_favourites_user_id", "user_favourites", ["user_id"])


def downgrade() -> None:
    op.drop_table("user_favourites")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
