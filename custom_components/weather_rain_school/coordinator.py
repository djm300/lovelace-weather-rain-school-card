"""Fetch hourly forecast and calculate rain summaries and school trip risks."""
from __future__ import annotations

from datetime import datetime, time, timedelta
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .const import (
    CONF_AFTERNOON_END,
    CONF_AFTERNOON_START,
    CONF_MORNING_END,
    CONF_MORNING_START,
    CONF_THRESHOLD,
    CONF_WEATHER_ENTITY,
    SCAN_INTERVAL,
)

_LOGGER = logging.getLogger(__name__)


def _parse_time(value: str) -> time:
    return time.fromisoformat(value)


def _mm(value, unit: str) -> float:
    amount = float(value or 0)
    if unit.lower() in ("in", "inch", "inches"):
        return amount * 25.4
    return amount


def _window_for_next_trip(now: datetime, start: time, end: time) -> tuple[datetime, datetime]:
    day = now.date()
    begin = datetime.combine(day, start, tzinfo=now.tzinfo)
    finish = datetime.combine(day, end, tzinfo=now.tzinfo)
    if finish <= begin:
        finish += timedelta(days=1)
    if finish <= now:
        begin += timedelta(days=1)
        finish += timedelta(days=1)
    return begin, finish


def _trip_values(forecast: list[dict], now: datetime, start: str, end: str, unit: str) -> tuple[float, bool, list[dict]]:
    begin, finish = _window_for_next_trip(now, _parse_time(start), _parse_time(end))
    amounts = []
    selected = []
    for item in forecast:
        try:
            instant = dt_util.as_local(dt_util.parse_datetime(item["datetime"]))
            amount = _mm(item.get("precipitation", 0), unit)
        except (KeyError, TypeError, ValueError):
            continue
        if instant < finish and instant + timedelta(hours=1) > begin:
            amounts.append(amount)
            selected.append({"datetime": instant, "precipitation": amount})
    return max(amounts, default=0.0), any(amount >= 0.2 for amount in amounts), selected


class WeatherRainSchoolCoordinator(DataUpdateCoordinator):
    """Coordinate hourly forecast-derived entities."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.entry = entry
        self.settings = {**entry.data, **entry.options}
        super().__init__(hass, _LOGGER, name="Weather Rain School", update_interval=SCAN_INTERVAL)

    async def _async_update_data(self) -> dict:
        entity_id = self.settings[CONF_WEATHER_ENTITY]
        try:
            response = await self.hass.services.async_call(
                "weather", "get_forecasts", {"type": "hourly"},
                target={"entity_id": entity_id}, blocking=True, return_response=True,
            )
        except Exception as err:
            raise UpdateFailed(f"Could not retrieve hourly forecast for {entity_id}: {err}") from err
        forecast = (response or {}).get(entity_id, {}).get("forecast", [])
        if not isinstance(forecast, list):
            raise UpdateFailed(f"Hourly forecast response for {entity_id} was invalid")
        state = self.hass.states.get(entity_id)
        unit = (state.attributes.get("precipitation_unit") if state else None) or "mm"
        now = dt_util.now()
        today = now.date()
        current_hour = now.replace(minute=0, second=0, microsecond=0)
        current = []
        for item in forecast:
            try:
                instant = dt_util.as_local(dt_util.parse_datetime(item["datetime"]))
                amount = _mm(item.get("precipitation", 0), unit)
            except (KeyError, TypeError, ValueError):
                continue
            if instant.date() == today and instant >= current_hour:
                current.append((instant, amount))
        peak_amount = max((amount for _, amount in current), default=0.0)
        peak = next((instant for instant, amount in current if amount == peak_amount and amount > 0), None)
        probability_end = now + timedelta(hours=24)
        probabilities = []
        rainy_hours = 0
        forecast_hours = 0
        for item in forecast:
            try:
                instant = dt_util.as_local(dt_util.parse_datetime(item["datetime"]))
            except (KeyError, TypeError, ValueError):
                continue
            if not now <= instant < probability_end:
                continue
            forecast_hours += 1
            try:
                amount = _mm(item.get("precipitation", 0), unit)
                if amount >= 0.1:
                    rainy_hours += 1
            except (TypeError, ValueError):
                pass
            try:
                probability = float(item["precipitation_probability"])
            except (KeyError, TypeError, ValueError):
                continue
            if 0 <= probability <= 100:
                probabilities.append(probability)
        morning_peak, morning_rain, morning_forecast = _trip_values(
            forecast, now, self.settings[CONF_MORNING_START], self.settings[CONF_MORNING_END], unit
        )
        afternoon_peak, afternoon_rain, afternoon_forecast = _trip_values(
            forecast, now, self.settings[CONF_AFTERNOON_START], self.settings[CONF_AFTERNOON_END], unit
        )
        threshold = float(self.settings[CONF_THRESHOLD])
        morning_two_day_rain = False
        for offset in (0, 1):
            day = now.date() + timedelta(days=offset)
            begin = datetime.combine(day, _parse_time(self.settings[CONF_MORNING_START]), tzinfo=now.tzinfo)
            finish = datetime.combine(day, _parse_time(self.settings[CONF_MORNING_END]), tzinfo=now.tzinfo)
            if finish <= begin:
                finish += timedelta(days=1)
            for item in forecast:
                try:
                    instant = dt_util.as_local(dt_util.parse_datetime(item["datetime"]))
                    amount = _mm(item.get("precipitation", 0), unit)
                except (KeyError, TypeError, ValueError):
                    continue
                if instant < finish and instant + timedelta(hours=1) > begin and amount >= 0.2:
                    morning_two_day_rain = True
                    break
        return {
            "forecast": forecast,
            "weather_entity": entity_id,
            "updated_at": now,
            "rain_expected_today": any(amount >= 0.1 for _, amount in current),
            "rain_today_total": sum(amount for _, amount in current),
            "rain_today_peak_hour": peak.strftime("%H:%M") if peak else "No rain expected",
            "rain_today_peak_amount": peak_amount,
            "rainchance_1d": max(probabilities) if probabilities else (100.0 if rainy_hours else 0.0),
            "rainchance_1d_method": "hourly_probability" if probabilities else "precipitation_present_fallback",
            "rainchance_1d_rainy_hours": rainy_hours,
            "rainchance_1d_forecast_hours": forecast_hours,
            "morning_max_precipitation": morning_peak,
            "morning_rain_expected": morning_peak >= threshold,
            "morning_any_precipitation": morning_rain,
            "morning_two_day_rain": morning_two_day_rain,
            "morning_forecast": morning_forecast,
            "afternoon_max_precipitation": afternoon_peak,
            "afternoon_rain_expected": afternoon_peak >= threshold,
            "afternoon_any_precipitation": afternoon_rain,
            "afternoon_forecast": afternoon_forecast,
            "threshold": threshold,
            "morning_start": self.settings[CONF_MORNING_START],
            "morning_end": self.settings[CONF_MORNING_END],
            "afternoon_start": self.settings[CONF_AFTERNOON_START],
            "afternoon_end": self.settings[CONF_AFTERNOON_END],
        }
