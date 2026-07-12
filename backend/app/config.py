import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    def __init__(self):
        self.environment = os.getenv("ENVIRONMENT", "uat").lower()
        self.region_id = os.getenv("REGION_ID", "sg")

        prefix = "PROD" if self.environment == "prod" else "UAT"

        self.app_key = os.getenv(f"{prefix}_APP_KEY", "")
        self.app_secret = os.getenv(f"{prefix}_APP_SECRET", "")
        self.api_endpoint = os.getenv(f"{prefix}_API_ENDPOINT", "")
        self.events_endpoint = os.getenv(f"{prefix}_EVENTS_ENDPOINT", "")

    @property
    def is_production(self) -> bool:
        return self.environment == "prod"


settings = Settings()
