"""Constants for Weather Rain School."""
from datetime import timedelta

DOMAIN = "weather_rain_school"
PLATFORMS = ["binary_sensor", "sensor"]
CONF_WEATHER_ENTITY = "weather_entity"
CONF_RAIN_CHANCE_ENTITY = "rain_chance_entity"
CONF_THRESHOLD = "heavy_rain_threshold"
CONF_MORNING_START = "morning_start"
CONF_MORNING_END = "morning_end"
CONF_AFTERNOON_START = "afternoon_start"
CONF_AFTERNOON_END = "afternoon_end"
DEFAULT_THRESHOLD = 2.0
DEFAULT_MORNING_START = "07:30:00"
DEFAULT_MORNING_END = "08:15:00"
DEFAULT_AFTERNOON_START = "15:00:00"
DEFAULT_AFTERNOON_END = "15:45:00"
SCAN_INTERVAL = timedelta(minutes=30)
CARD_URL = "/weather-rain-school/weather-rain-school-card.js"
