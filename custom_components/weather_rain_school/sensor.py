"""Forecast summary and commute precipitation sensors."""
from __future__ import annotations

from homeassistant.components.sensor import SensorEntity, SensorDeviceClass, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities) -> None:
    coordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([
        ForecastSensor(coordinator, entry, "rain_today_total", "Rain today total", "rain_today_total", "mdi:weather-pouring", unit="mm"),
        ForecastSensor(coordinator, entry, "rain_today_peak_hour", "Meeste neerslag rond", "rain_today_peak_hour", "mdi:clock-alert-outline"),
        ForecastSensor(coordinator, entry, "rain_today_peak_amount", "Neerslag in dat uur", "rain_today_peak_amount", "mdi:weather-lightning-rainy", unit="mm"),
        ForecastSensor(coordinator, entry, "morning_max_precipitation", "Morning school trip rainfall", "morning_max_precipitation", "mdi:weather-pouring", unit="mm"),
        ForecastSensor(coordinator, entry, "afternoon_max_precipitation", "Afternoon school trip rainfall", "afternoon_max_precipitation", "mdi:weather-pouring", unit="mm"),
    ])


class ForecastSensor(CoordinatorEntity, SensorEntity):
    """Expose a coordinator forecast value as a sensor."""

    _attr_has_entity_name = True

    def __init__(self, coordinator, entry, key, name, data_key, icon, unit=None):
        super().__init__(coordinator)
        self._data_key = data_key
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_icon = icon
        self._attr_native_unit_of_measurement = unit
        if unit:
            self._attr_state_class = SensorStateClass.MEASUREMENT
            if unit == "mm":
                self._attr_device_class = SensorDeviceClass.PRECIPITATION
            elif unit == "%":
                self._attr_native_unit_of_measurement = "%"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name=entry.title,
            manufacturer="Weather Rain School",
            model="Hourly forecast",
        )

    @property
    def native_value(self):
        value = self.coordinator.data.get(self._data_key)
        if self._data_key in ("rain_today_total", "rain_today_peak_amount", "morning_max_precipitation", "afternoon_max_precipitation"):
            return round(float(value or 0), 1)
        return value

    @property
    def extra_state_attributes(self):
        data = self.coordinator.data
        attrs = {"weather_entity": data["weather_entity"], "metric": self._data_key, "rain_chance_entity": data.get("rain_chance_entity")}
        if self._data_key.startswith("morning_"):
            attrs.update({"trip": "morning", "trip_start": data["morning_start"], "trip_end": data["morning_end"], "heavy_rain_threshold_mm_h": data["threshold"]})
        elif self._data_key.startswith("afternoon_"):
            attrs.update({"trip": "afternoon", "trip_start": data["afternoon_start"], "trip_end": data["afternoon_end"], "heavy_rain_threshold_mm_h": data["threshold"]})
        return attrs
