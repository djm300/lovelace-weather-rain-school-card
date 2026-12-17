"""Rain expectation binary sensors."""
from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorEntity, BinarySensorDeviceClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities) -> None:
    coordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([
        RainBinarySensor(coordinator, entry, "rain_expected_today", "Regen vandaag", "rain_expected_today", "mdi:weather-rainy"),
        RainBinarySensor(coordinator, entry, "rain_expected_today_en", "Rain expected today", "rain_expected_today", "mdi:weather-rainy"),
        RainBinarySensor(coordinator, entry, "morning_school_trip", "Morning school trip heavy rain", "morning_rain_expected", "mdi:weather-pouring", trip="morning"),
        RainBinarySensor(coordinator, entry, "afternoon_school_trip", "Afternoon school trip heavy rain", "afternoon_rain_expected", "mdi:weather-pouring", trip="afternoon"),
        RainBinarySensor(coordinator, entry, "kids_school_trip_rain", "Kids regen schoolrit", "school_trip_any_rain", "mdi:alert"),
        RainBinarySensor(coordinator, entry, "kids_morning_rain", "Kids regen vandaag en morgen", "morning_two_day_rain", "mdi:weather-rainy"),
    ])


class RainBinarySensor(CoordinatorEntity, BinarySensorEntity):
    """Forecast-derived yes/no rain entity."""

    _attr_device_class = BinarySensorDeviceClass.MOISTURE
    _attr_has_entity_name = True

    def __init__(self, coordinator, entry, key, name, data_key, icon, trip=None):
        super().__init__(coordinator)
        self._data_key = data_key
        self._trip = trip
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_icon = icon
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name=entry.title,
            manufacturer="Weather Rain School",
            model="Hourly forecast",
        )

    @property
    def is_on(self):
        if self._data_key == "school_trip_any_rain":
            return self.coordinator.data["morning_any_precipitation"] or self.coordinator.data["afternoon_any_precipitation"]
        return self.coordinator.data.get(self._data_key, False)

    @property
    def extra_state_attributes(self):
        data = self.coordinator.data
        attrs = {"weather_entity": data["weather_entity"], "heavy_rain_threshold": data["threshold"], "metric": self._data_key, "rain_chance_entity": data.get("rain_chance_entity")}
        if self._trip:
            attrs.update({
                "trip": self._trip,
                "trip_start": data[f"{self._trip}_start"],
                "trip_end": data[f"{self._trip}_end"],
                "maximum_precipitation_mm": data[f"{self._trip}_max_precipitation"],
            })
        return attrs
