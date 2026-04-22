"""fix column types for timescaledb best practices

Revision ID: 003
Revises: 002
Create Date: 2026-03-15
"""
from typing import Sequence, Union

from alembic import op

revision: str = "003"
down_revision: Union[str, None] = "002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The continuous aggregate DDL — stored here so upgrade and downgrade share it
_CAGG_DDL = """
    CREATE MATERIALIZED VIEW carpark_hourly_avg
    WITH (timescaledb.continuous) AS
    SELECT
        carpark_number,
        lot_type,
        time_bucket('1 hour', timestamp) AS bucket,
        AVG(lots_available::float / NULLIF(total_lots, 0)) AS avg_occupancy_rate,
        MIN(lots_available) AS min_available,
        MAX(lots_available) AS max_available,
        AVG(lots_available)::int AS avg_available,
        MAX(total_lots) AS total_lots
    FROM carpark_availability
    GROUP BY carpark_number, lot_type, bucket
    WITH NO DATA
"""

_CAGG_POLICY = """
    SELECT add_continuous_aggregate_policy(
        'carpark_hourly_avg',
        start_offset => INTERVAL '3 days',
        end_offset   => INTERVAL '1 hour',
        schedule_interval => INTERVAL '1 hour',
        if_not_exists => TRUE
    )
"""


def upgrade() -> None:
    # TimescaleDB's internal partial views reference hypertable columns, so we
    # must drop the continuous aggregate before altering column types, then
    # recreate it afterwards.
    op.execute("SELECT remove_continuous_aggregate_policy('carpark_hourly_avg', if_exists => TRUE)")
    op.execute("DROP MATERIALIZED VIEW IF EXISTS carpark_hourly_avg")

    # VARCHAR → TEXT
    op.execute("ALTER TABLE carpark_availability ALTER COLUMN carpark_number TYPE TEXT")
    op.execute("ALTER TABLE carpark_availability ALTER COLUMN lot_type TYPE TEXT")

    # TIMESTAMP → TIMESTAMPTZ
    op.execute("""
        ALTER TABLE carpark_availability
        ALTER COLUMN update_datetime TYPE TIMESTAMPTZ
        USING update_datetime AT TIME ZONE 'UTC'
    """)
    op.execute("""
        ALTER TABLE carpark_availability
        ALTER COLUMN created_at TYPE TIMESTAMPTZ
        USING created_at AT TIME ZONE 'UTC'
    """)

    # Include id in compress_orderby so TimescaleDB doesn't warn about it
    op.execute("""
        ALTER TABLE carpark_availability SET (
            timescaledb.compress_orderby = 'timestamp DESC, id DESC'
        )
    """)

    # Recreate continuous aggregate and its refresh policy
    op.execute(_CAGG_DDL)
    op.execute(_CAGG_POLICY)


def downgrade() -> None:
    op.execute("SELECT remove_continuous_aggregate_policy('carpark_hourly_avg', if_exists => TRUE)")
    op.execute("DROP MATERIALIZED VIEW IF EXISTS carpark_hourly_avg")

    op.execute("ALTER TABLE carpark_availability ALTER COLUMN carpark_number TYPE VARCHAR(20)")
    op.execute("ALTER TABLE carpark_availability ALTER COLUMN lot_type TYPE VARCHAR(1)")
    op.execute("""
        ALTER TABLE carpark_availability
        ALTER COLUMN update_datetime TYPE TIMESTAMP
        USING update_datetime AT TIME ZONE 'UTC'
    """)
    op.execute("""
        ALTER TABLE carpark_availability
        ALTER COLUMN created_at TYPE TIMESTAMP
        USING created_at AT TIME ZONE 'UTC'
    """)
    op.execute("""
        ALTER TABLE carpark_availability SET (
            timescaledb.compress_orderby = 'timestamp DESC'
        )
    """)

    op.execute(_CAGG_DDL)
    op.execute(_CAGG_POLICY)
