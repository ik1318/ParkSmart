from celery import Celery
from app.config import settings

celery = Celery(
    "carpark",
    broker=settings.broker_url,
    include=["app.tasks.collector"],
)

celery.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Singapore",
    enable_utc=True,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "collect-carpark-availability": {
            "task": "app.tasks.collector.collect_availability",
            "schedule": 60.0,
        },
    },
)
