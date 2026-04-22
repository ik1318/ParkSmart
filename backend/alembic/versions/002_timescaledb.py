"""timescaledb hypertable + compression

Revision ID: 002
Revises: 001
Create Date: 2026-03-15
"""
from typing import Sequence, Union

from alembic import op

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE")

    # TimescaleDB requires the partition column (timestamp) to be part of any
    # unique constraint. Replace the id-only primary key with (id, timestamp).
    op.execute("ALTER TABLE carpark_availability DROP CONSTRAINT carpark_availability_pkey")
    op.execute("ALTER TABLE carpark_availability ADD PRIMARY KEY (id, timestamp)")

    op.execute("""
        SELECT create_hypertable(
            'carpark_availability',
            'timestamp',
            migrate_data => TRUE,
            if_not_exists => TRUE
        )
    """)

    op.execute("""
        ALTER TABLE carpark_availability SET (
            timescaledb.compress,
            timescaledb.compress_segmentby = 'carpark_number,lot_type',
            timescaledb.compress_orderby = 'timestamp DESC'
        )
    """)

    op.execute("""
        SELECT add_compression_policy(
            'carpark_availability',
            INTERVAL '7 days',
            if_not_exists => TRUE
        )
    """)

    op.execute("""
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
    """)

    op.execute("""
        SELECT add_continuous_aggregate_policy(
            'carpark_hourly_avg',
            start_offset => INTERVAL '3 days',
            end_offset   => INTERVAL '1 hour',
            schedule_interval => INTERVAL '1 hour',
            if_not_exists => TRUE
        )
    """)


def downgrade() -> None:
    op.execute("SELECT remove_continuous_aggregate_policy('carpark_hourly_avg', if_exists => TRUE)")
    op.execute("DROP MATERIALIZED VIEW IF EXISTS carpark_hourly_avg")
    op.execute("SELECT remove_compression_policy('carpark_availability', if_exists => TRUE)")
