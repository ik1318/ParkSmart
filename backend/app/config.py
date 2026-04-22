from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://carpark:carpark@localhost:5432/carpark"
    broker_url: str = "amqp://guest:guest@localhost:5672//"
    api_base_url: str = "https://api.data.gov.sg/v1"
    secret_key: str = "changeme_generate_with_openssl_rand_hex_32"
    access_token_expire_minutes: int = 60

    model_config = {"env_file": ".env"}


settings = Settings()
