# Weather Rain School

A Home Assistant custom integration that fetches hourly forecasts from an existing weather entity, creates rain and school-trip sensors, and bundles a Lovelace forecast card.

## Install with HACS

1. If you added the old card repository to HACS as a **Dashboard**, remove that listing. Add `djm300/lovelace-weather-rain-school-card` as a custom repository, choosing **Integration**.
2. Install **Weather Rain School** and restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration**, search for **Weather Rain School**, and choose the weather entity, heavy-rain threshold, and school trip times.
4. Add the bundled card to a dashboard. The JavaScript module is registered automatically by the integration.

The settings can be changed from the integration's **Configure** screen. The integration refreshes forecasts every 30 minutes.

## Entities

For the configured weather entity, the integration creates:

- **Regen vandaag**: whether at least 0.1 mm is forecast for the rest of today.
- **Rain today total**: sum of hourly precipitation remaining today, in mm.
- **Meeste neerslag rond** and **Neerslag in dat uur**: peak forecast hour and its amount.
- **Morning school trip heavy rain** and **Afternoon school trip heavy rain**: on when an hourly forecast overlaps the configured trip and meets the threshold.
- **Morning school trip rainfall** and **Afternoon school trip rainfall**: maximum hourly precipitation during each next trip window, in mm.
- **Rainchance 1d**: the maximum hourly precipitation probability in the next 24 hours when the weather entity provides that field. If it does not, the sensor reports 100% when any hourly forecast is at least 0.1 mm and otherwise 0%; its `calculation_method` attribute identifies this fallback.

## Lovelace card

Choose one of the integration's school trip binary sensors as the card's **Weather Rain School sensor**. The card finds its weather entity, trip settings, threshold, and rain chance from the integration. The remaining card options are display name, forecast length, and the optional example-data toggle.

```yaml
type: custom:weather-rain-school-card
entity: binary_sensor.school_weather_weather_home_morning_school_trip_heavy_rain
name: School weather
hours_to_show: 24
# Optional screenshot comparison profile:
example_data: true
```

The card shows the daily rain summary and commute risk sensors above the hourly chart. Heavy rainfall bars show an umbrella and the forecast mm amount. Temperature is on the left axis and rainfall on the right.

## Development

```sh
npm run build
```
