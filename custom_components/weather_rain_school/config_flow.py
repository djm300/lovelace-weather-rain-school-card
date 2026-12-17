"""Config flow for Weather Rain School."""
from __future__ import annotations

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector

from .const import (
    CONF_AFTERNOON_END,
    CONF_AFTERNOON_START,
    CONF_MORNING_END,
    CONF_MORNING_START,
    CONF_RAIN_CHANCE_ENTITY,
    CONF_THRESHOLD,
    CONF_WEATHER_ENTITY,
    DEFAULT_AFTERNOON_END,
    DEFAULT_AFTERNOON_START,
    DEFAULT_MORNING_END,
    DEFAULT_MORNING_START,
    DEFAULT_THRESHOLD,
    DOMAIN,
)


def _schema(defaults: dict, include_weather_entity: bool = True) -> vol.Schema:
    rain_chance_key = (
        vol.Optional(CONF_RAIN_CHANCE_ENTITY, default=defaults[CONF_RAIN_CHANCE_ENTITY])
        if defaults.get(CONF_RAIN_CHANCE_ENTITY)
        else vol.Optional(CONF_RAIN_CHANCE_ENTITY)
    )
    schema = {
        vol.Required(CONF_THRESHOLD, default=defaults.get(CONF_THRESHOLD, DEFAULT_THRESHOLD)): selector.NumberSelector(
            selector.NumberSelectorConfig(min=0.1, max=50, step=0.1, mode=selector.NumberSelectorMode.BOX, unit_of_measurement="mm/h")
        ),
        vol.Required(CONF_MORNING_START, default=defaults.get(CONF_MORNING_START, DEFAULT_MORNING_START)): selector.TimeSelector(),
        vol.Required(CONF_MORNING_END, default=defaults.get(CONF_MORNING_END, DEFAULT_MORNING_END)): selector.TimeSelector(),
        vol.Required(CONF_AFTERNOON_START, default=defaults.get(CONF_AFTERNOON_START, DEFAULT_AFTERNOON_START)): selector.TimeSelector(),
        vol.Required(CONF_AFTERNOON_END, default=defaults.get(CONF_AFTERNOON_END, DEFAULT_AFTERNOON_END)): selector.TimeSelector(),
        rain_chance_key: selector.EntitySelector(selector.EntitySelectorConfig(domain="sensor")),
    }
    if include_weather_entity:
        schema[vol.Required(CONF_WEATHER_ENTITY, default=defaults.get(CONF_WEATHER_ENTITY))] = selector.EntitySelector(
            selector.EntitySelectorConfig(domain="weather")
        )
    return vol.Schema(schema)


class WeatherRainSchoolConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Set up the weather entity and trip forecast settings."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        if user_input is not None:
            entity = user_input[CONF_WEATHER_ENTITY]
            await self.async_set_unique_id(entity)
            self._abort_if_unique_id_configured()
            return self.async_create_entry(title=f"School weather ({entity})", data=user_input)
        return self.async_show_form(step_id="user", data_schema=_schema({}))

    @staticmethod
    def async_get_options_flow(config_entry):
        return WeatherRainSchoolOptionsFlow()


class WeatherRainSchoolOptionsFlow(config_entries.OptionsFlow):
    """Edit weather entity and school trip settings."""

    async def async_step_init(self, user_input=None):
        defaults = {**self.config_entry.data, **self.config_entry.options}
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        return self.async_show_form(step_id="init", data_schema=_schema(defaults, include_weather_entity=False))
