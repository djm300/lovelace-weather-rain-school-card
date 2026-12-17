# Weather Rain School Card

A Home Assistant Lovelace card for hourly weather, rain in mm, heavy-rain highlighting, and school commute windows.

## Install with HACS

This repository is a HACS dashboard plugin. Add `djm300/lovelace-weather-rain-school-card` as a custom repository in HACS, choose the **Dashboard** category, and install it. Add the resource URL shown by HACS as a JavaScript module if HACS does not add it automatically.

## Manual installation

Copy `dist/weather-rain-school-card.js` to `/config/www/weather-rain-school-card.js`, then add `/local/weather-rain-school-card.js` as a JavaScript module under **Settings → Dashboards → Resources**.

Add the card to a dashboard in YAML mode:

```yaml
type: custom:weather-rain-school-card
entity: weather.home
name: School weather
hours_to_show: 24
heavy_rain_threshold: 2
morning_start: "07:30"
morning_end: "08:15"
afternoon_start: "15:00"
afternoon_end: "15:45"
```

Set `entity` to any Home Assistant weather entity that provides an hourly forecast. Commute times use local time and are optional. `heavy_rain_threshold` is measured in millimetres per hour. `hours_to_show` can be set from 1 to 48.

## Development

```sh
npm test
npm run build
```
