const CARD_TAG = "weather-rain-school-card";
const DEFAULT_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;
const EXAMPLE_TEMPERATURES = [10.5, 10.4, 9.0, 9.0, 8.7, 8.0, 8.1, 8.5, 9.5, 10.0, 9.6, 10.0, 10.4, 10.3, 10.3, 10.5, 10.8, 11.0, 10.8, 11.0, 12.6, 12.8, 10.9, 10.4];
const EXAMPLE_RAINFALL = [0.1, 0, 0, 0.2, 0.2, 0.5, 1.5, 3.2, 0.1, 0, 0, 0, 0.1, 0, 0, 0.4, 0.7, 0.1, 0.2, 0.8, 0.8, 0, 0.1, 0];
const EXAMPLE_FORECAST = EXAMPLE_TEMPERATURES.map((temperature, index) => {
  const precipitation = EXAMPLE_RAINFALL[index];
  return {
    temperature,
    precipitation,
    condition: precipitation >= 2 ? "pouring" : precipitation > 0 ? "rainy" : "cloudy",
  };
});

export function precipitationInMillimeters(value, unit = "mm") {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return /^(in|inch|inches)$/i.test(String(unit).trim()) ? amount * 25.4 : amount;
}

export function getTimeWindowSegments(forecast, start, end) {
  if (!isTime(start) || !isTime(end) || !Array.isArray(forecast)) return [];
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const segments = [];

  forecast.forEach((item, index) => {
    const instant = new Date(item.datetime);
    if (!Number.isFinite(instant.getTime())) return;
    const intervalEnd = new Date(instant.getTime() + HOUR_MS);
    for (let dayOffset = -1; dayOffset <= 1; dayOffset += 1) {
      const day = new Date(instant);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() + dayOffset);
      const windowStart = new Date(day);
      windowStart.setHours(sh, sm, 0, 0);
      const windowEnd = new Date(day);
      windowEnd.setHours(eh, em, 0, 0);
      if (windowEnd <= windowStart) windowEnd.setDate(windowEnd.getDate() + 1);

      const overlapStart = Math.max(instant.getTime(), windowStart.getTime());
      const overlapEnd = Math.min(intervalEnd.getTime(), windowEnd.getTime());
      if (overlapEnd > overlapStart) {
        segments.push({
          index,
          from: (overlapStart - instant.getTime()) / HOUR_MS,
          to: (overlapEnd - instant.getTime()) / HOUR_MS,
        });
      }
    }
  });
  return segments;
}

function getExampleForecast(now = new Date()) {
  const firstHour = new Date(now);
  firstHour.setMinutes(0, 0, 0);
  return EXAMPLE_FORECAST.map((item, index) => ({
    ...item,
    datetime: new Date(firstHour.getTime() + index * HOUR_MS).toISOString(),
  }));
}

function isTime(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}

function safeNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function weatherIcon(condition = "") {
  const value = String(condition).toLowerCase();
  if (value.includes("lightning")) return "mdi:weather-lightning-rainy";
  if (value.includes("pour")) return "mdi:weather-pouring";
  if (value.includes("rain")) return "mdi:weather-rainy";
  if (value.includes("snow")) return "mdi:weather-snowy";
  if (value.includes("fog")) return "mdi:weather-fog";
  if (value.includes("wind")) return "mdi:weather-windy";
  if (value.includes("cloud")) return "mdi:weather-cloudy";
  if (value.includes("sun") || value.includes("clear")) return "mdi:weather-sunny";
  return "mdi:weather-partly-cloudy";
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

const BaseElement = globalThis.HTMLElement ?? class {};

export class WeatherRainSchoolCard extends BaseElement {
  static getStubConfig(hass, entities = [], entitiesFallback = []) {
    const candidates = [...entities, ...entitiesFallback];
    const entity = candidates.find((item) => item.startsWith("binary_sensor.") && hass?.states?.[item]?.attributes?.weather_entity)
      || candidates.find((item) => item.startsWith("binary_sensor.")) || "";
    return { entity, hours_to_show: DEFAULT_HOURS, example_data: false };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { filter: [{ domain: "binary_sensor" }] } } },
        { name: "name", selector: { text: {} } },
        {
          name: "hours_to_show",
          default: DEFAULT_HOURS,
          selector: { number: { min: 1, max: 48, step: 1, mode: "slider" } },
        },
        { name: "example_data", default: false, selector: { boolean: {} } },
      ],
      computeLabel: (field) => ({
        name: "Card name",
        hours_to_show: "Forecast hours",
        entity: "Weather Rain School sensor",
        example_data: "Use example data",
      })[field.name],
      computeHelper: (field) => {
        if (field.name === "entity") return "Select a morning or afternoon trip sensor created by the Weather Rain School integration. Configure weather, threshold, and trip times in the integration settings.";
        if (field.name === "example_data") return "Use the bundled 24-hour reference profile to compare the chart with the screenshot. Times shift to start at the current hour.";
        return undefined;
      },
    };
  }

  constructor() {
    super();
    this._config = null;
    this._hass = null;
    this._forecast = [];
    this._unsubscribe = null;
    this._generation = 0;
    this._loading = false;
    this._error = "";
    this.attachShadow?.({ mode: "open" });
  }

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("Card configuration is required");
    const entity = config.entity ?? config.weather_entity;
    if (!entity || !String(entity).startsWith("binary_sensor.")) {
      throw new Error("Select a binary sensor created by the Weather Rain School integration");
    }
    this._config = {
      ...config,
      entity,
      hours_to_show: Math.max(1, Math.min(48, Number(config.hours_to_show) || DEFAULT_HOURS)),
    };
    this._syncSubscription();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._syncSubscription();
    this._render();
  }

  get hass() { return this._hass; }
  getCardSize() { return 5; }

  connectedCallback() {
    this._syncSubscription();
  }

  disconnectedCallback() {
    this._generation += 1;
    this._unsubscribe?.();
    this._unsubscribe = null;
  }

  _syncSubscription() {
    if (!this._config) return;
    const hasExampleData = Boolean(this._config.example_data);
    const weatherEntity = this._integrationSettings().weatherEntity;
    const key = hasExampleData ? "example-data" : `weather:${weatherEntity || "missing"}|hourly`;
    if (this._subscriptionKey === key && (hasExampleData || this._unsubscribe || this._loading)) return;
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._subscriptionKey = key;
    this._forecast = [];
    this._error = "";
    const generation = ++this._generation;

    if (hasExampleData) {
      this._forecast = getExampleForecast();
      this._loading = false;
      this._render();
      return;
    }
    if (!weatherEntity) {
      this._loading = false;
      this._error = "Select a sensor from the Weather Rain School integration.";
      this._render();
      return;
    }
    if (!this._hass?.connection?.subscribeMessage) {
      this._loading = false;
      return;
    }

    this._loading = true;
    this._render();

    this._hass.connection.subscribeMessage((event) => {
      if (generation !== this._generation) return;
      this._forecast = Array.isArray(event?.forecast) ? event.forecast : [];
      this._error = this._forecast.length ? "" : "No hourly forecast data is available for this entity.";
      this._loading = false;
      this._render();
    }, {
      type: "weather/subscribe_forecast",
      entity_id: weatherEntity,
      forecast_type: "hourly",
    }).then((unsubscribe) => {
      if (generation !== this._generation) {
        unsubscribe?.();
        return;
      }
      this._unsubscribe = unsubscribe;
      this._loading = false;
      this._render();
    }).catch((error) => {
      if (generation !== this._generation) return;
      this._loading = false;
      this._error = error?.message || "Could not load the hourly forecast.";
      this._render();
    });
  }

  _integrationSettings() {
    const selected = this._hass?.states?.[this._config?.entity];
    const weatherEntity = selected?.attributes?.weather_entity;
    const related = Object.values(this._hass?.states || {}).filter((item) => item.attributes?.weather_entity === weatherEntity);
    const trip = (name) => related.find((item) => item.attributes?.trip === name)?.attributes;
    const anchor = selected?.attributes || {};
    return {
      weatherEntity,
      threshold: Number(anchor.heavy_rain_threshold ?? related.find((item) => item.attributes?.heavy_rain_threshold !== undefined)?.attributes?.heavy_rain_threshold ?? 2),
      morningStart: trip("morning")?.trip_start,
      morningEnd: trip("morning")?.trip_end,
      afternoonStart: trip("afternoon")?.trip_start,
      afternoonEnd: trip("afternoon")?.trip_end,
    };
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const { weatherEntity, threshold } = this._integrationSettings();
    const state = this._hass?.states?.[weatherEntity];
    const display = this._forecast.slice(0, this._config.hours_to_show);
    const exampleMode = Boolean(this._config.example_data);
    const precipitationUnit = exampleMode ? "mm" : (state?.attributes?.precipitation_unit || "mm");
    const temperatureUnit = state?.attributes?.temperature_unit || this._hass?.config?.unit_system?.temperature || "°C";
    const title = this._config.name || state?.attributes?.friendly_name || "Weather and school rain forecast";
    const subtitle = display.length
      ? `${exampleMode ? "EXAMPLE DATA · " : ""}${display.length} hour forecast${threshold > 0 ? ` · Heavy rain ≥ ${threshold} mm/h` : ""}`
      : "Hourly forecast";
    const body = this._loading
      ? '<div class="message" role="status">Loading hourly forecast…</div>'
      : this._error
        ? `<div class="message error" role="status">${escapeText(this._error)}</div>`
        : display.length
          ? this._chart(display, precipitationUnit, temperatureUnit)
          : '<div class="message">No hourly forecast data is available.</div>';

    this.shadowRoot.innerHTML = `
      <style>${this._styles()}</style>
      <ha-card>
        <header><div><h2>${escapeText(title)}</h2><p>${escapeText(subtitle)}</p></div><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon></header>
        ${this._integrationSummary(exampleMode ? null : weatherEntity)}
        ${body}
      </ha-card>`;
  }

  _integrationSummary(weatherEntity) {
    if (!weatherEntity || !this._hass?.states) return "";
    const related = Object.values(this._hass.states).filter((item) => item.attributes?.weather_entity === weatherEntity);
    if (!related.length) return "";
    const byMetric = (metric) => related.find((item) => item.attributes?.metric === metric);
    const value = (metric) => byMetric(metric)?.state;
    const trip = (name) => related.find((item) => item.attributes?.trip === name && item.attributes?.metric === `${name}_rain_expected`);
    const rainToday = byMetric("rain_expected_today")?.state === "on" ? "Expected" : "Not expected";
    const morning = trip("morning")?.state === "on" ? "Heavy rain expected" : "No heavy rain expected";
    const afternoon = trip("afternoon")?.state === "on" ? "Heavy rain expected" : "No heavy rain expected";
    const total = value("rain_today_total");
    const peakTime = value("rain_today_peak_hour");
    const peakAmount = value("rain_today_peak_amount");
    const chanceEntity = related.find((item) => item.attributes?.rain_chance_entity)?.attributes?.rain_chance_entity;
    const chance = chanceEntity ? this._hass.states[chanceEntity]?.state : null;
    return `<section class="forecast-summary" aria-label="Rain summary">
      <div class="summary-row"><span>Rain today</span><strong>${escapeText(rainToday)}</strong></div>
      <div class="summary-row"><span>Expected total today</span><strong>${escapeText(total ?? "—")} mm</strong></div>
      <div class="summary-row"><span>Peak rainfall</span><strong>${escapeText(peakTime ?? "—")} · ${escapeText(peakAmount ?? "—")} mm</strong></div>
      <div class="summary-row"><span>Rainchance 1d</span><strong>${escapeText(chance ?? "—")}%</strong></div>
      <div class="trip-summary"><span class="${trip("morning")?.state === "on" ? "trip-risk" : ""}">Morning trip: ${escapeText(morning)}</span><span class="${trip("afternoon")?.state === "on" ? "trip-risk" : ""}">Afternoon trip: ${escapeText(afternoon)}</span></div>
    </section>`;
  }

  _chart(forecast, precipitationUnit, temperatureUnit) {
    const { threshold, morningStart, morningEnd, afternoonStart, afternoonEnd } = this._integrationSettings();
    const width = Math.max(520, forecast.length * 38);
    const height = 238;
    const pad = { left: 58, right: 58, top: 16, bottom: 34 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const slot = plotWidth / forecast.length;
    const rainValues = forecast.map((item) => precipitationInMillimeters(item.precipitation, precipitationUnit));
    const maxRainValue = Math.max(threshold || 0, ...rainValues.filter(Number.isFinite), 1);
    const rainMax = Math.max(1, Math.ceil(maxRainValue * 1.15 * 2) / 2);
    const temperatures = forecast.map((item) => safeNumber(item.temperature)).filter((value) => value !== null);
    const lowTemp = temperatures.length ? Math.min(...temperatures) : 0;
    const highTemp = temperatures.length ? Math.max(...temperatures) : 1;
    const tempPadding = Math.max(1, (highTemp - lowTemp) * 0.18);
    const tempMin = lowTemp - tempPadding;
    const tempMax = highTemp + tempPadding;
    const x = (index) => pad.left + slot * (index + 0.5);
    const rainY = (value) => pad.top + plotHeight * (1 - value / rainMax);
    const tempY = (value) => pad.top + plotHeight * (1 - (value - tempMin) / (tempMax - tempMin));
    const morning = getTimeWindowSegments(forecast, morningStart, morningEnd);
    const afternoon = getTimeWindowSegments(forecast, afternoonStart, afternoonEnd);
    const commuteRects = [...morning.map((segment) => ({ ...segment, kind: "morning" })), ...afternoon.map((segment) => ({ ...segment, kind: "afternoon" }))]
      .map(({ index, from, to, kind }) => `<rect class="commute ${kind}" x="${(pad.left + index * slot + from * slot).toFixed(2)}" y="${pad.top}" width="${((to - from) * slot).toFixed(2)}" height="${plotHeight}" rx="4"><title>${kind === "morning" ? "Morning" : "Afternoon"} school travel</title></rect>`).join("");
    const grid = [0, 0.5, 1].map((fraction) => {
      const y = pad.top + plotHeight * fraction;
      const rainValue = (rainMax * (1 - fraction)).toFixed(1);
      const temperatureValue = (tempMax - (tempMax - tempMin) * fraction).toFixed(1);
      return `<line class="grid" x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}"/><text class="axis temp-axis" x="${pad.left - 7}" y="${y + 4}" text-anchor="end">${temperatureValue}</text><text class="axis rain-axis" x="${width - pad.right + 7}" y="${y + 4}">${rainValue}</text>`;
    }).join("");
    const axisTitles = `<text class="axis-title" transform="translate(14 ${pad.top + plotHeight / 2}) rotate(-90)" text-anchor="middle">Temperature (${escapeText(temperatureUnit)})</text><text class="axis-title" transform="translate(${width - 14} ${pad.top + plotHeight / 2}) rotate(90)" text-anchor="middle">Rainfall (mm)</text>`;
    const bars = forecast.map((item, index) => {
      const value = rainValues[index];
      if (value === null) return "";
      const barWidth = Math.min(18, slot * 0.58);
      const y = rainY(value);
      const isHeavy = threshold > 0 && value >= threshold;
      const date = new Date(item.datetime);
      const label = Number.isFinite(date.getTime()) ? date.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "Forecast";
      return `<rect class="rain-bar${isHeavy ? " heavy" : ""}" x="${(x(index) - barWidth / 2).toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${Math.max(1, pad.top + plotHeight - y).toFixed(2)}" rx="3"><title>${escapeText(label)} · ${value.toFixed(1)} mm${isHeavy ? " · Heavy rain" : ""}</title></rect>`;
    }).join("");
    const points = forecast.map((item, index) => {
      const temp = safeNumber(item.temperature);
      return temp === null ? null : `${x(index).toFixed(2)},${tempY(temp).toFixed(2)}`;
    });
    const lineSegments = [];
    let active = [];
    points.forEach((point) => {
      if (point) active.push(point);
      else if (active.length) { lineSegments.push(active.join(" ")); active = []; }
    });
    if (active.length) lineSegments.push(active.join(" "));
    const temperatureLine = lineSegments.map((segment) => `<polyline class="temperature-line" points="${segment}"/>`).join("");
    const dots = forecast.map((item, index) => {
      const temp = safeNumber(item.temperature);
      if (temp === null) return "";
      return `<circle class="temperature-dot" cx="${x(index)}" cy="${tempY(temp)}" r="3.5"><title>${temp.toFixed(1)} ${escapeText(temperatureUnit)}</title></circle>`;
    }).join("");
    const heavyRainAnnotations = forecast.map((item, index) => {
      const value = rainValues[index];
      if (value === null || threshold <= 0 || value < threshold) return "";
      const barTop = rainY(value);
      const umbrellaY = Math.min(pad.top + plotHeight - 22, barTop + 16);
      const labelY = Math.max(pad.top + 10, barTop - 5);
      return `<g class="heavy-rain-annotation" aria-label="Heavy rain: ${value.toFixed(1)} millimetres this hour"><title>${value.toFixed(1)} mm expected this hour</title><text class="heavy-rain-value" x="${x(index)}" y="${labelY}" text-anchor="middle">${value.toFixed(1)} mm</text><g class="umbrella-icon" transform="translate(${(x(index) - 7).toFixed(2)} ${umbrellaY.toFixed(2)}) scale(0.58)"><path class="umbrella-canopy" d="M12 3C6.48 3 2 7.48 2 13h20C22 7.48 17.52 3 12 3Z"/><path class="umbrella-ribs" d="M12 3v10M7 5.2V13M17 5.2V13M12 13v6a2 2 0 0 0 4 0"/></g></g>`;
    }).join("");
    const timeLabels = forecast.map((item, index) => {
      const date = new Date(item.datetime);
      if (index % Math.max(1, Math.ceil(forecast.length / 8)) !== 0 || !Number.isFinite(date.getTime())) return "";
      return `<text class="axis time-axis" x="${x(index)}" y="${height - 10}" text-anchor="middle">${escapeText(date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}</text>`;
    }).join("");
    const icons = forecast.map((item, index) => {
      if (index % Math.max(1, Math.ceil(forecast.length / 12)) !== 0) return "";
      const condition = item.condition || "";
      return `<ha-icon class="forecast-icon" icon="${weatherIcon(condition)}" style="left:${((x(index) / width) * 100).toFixed(3)}%" title="${escapeText(condition)}"></ha-icon>`;
    }).join("");
    const tempLegend = temperatures.length ? `<span class="legend-item"><i class="temp-swatch"></i>Temperature (${escapeText(temperatureUnit)})</span>` : "";
    const commuteLegend = morning.length || afternoon.length
      ? `<span class="legend-item"><i class="commute-swatch"></i>School travel</span>` : "";
    return `<div class="chart-wrap">
      <div class="legend"><span class="legend-item"><i class="rain-swatch"></i>Rain (mm)</span>${tempLegend}${commuteLegend}</div>
      <div class="icon-row" aria-hidden="true">${icons}</div>
      <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Hourly forecast with temperature in ${escapeText(temperatureUnit)} on the left axis and rainfall in millimetres on the right axis">
        ${grid}${commuteRects}${bars}${temperatureLine}${dots}${heavyRainAnnotations}${axisTitles}${timeLabels}
      </svg>
      <div class="chart-foot"><span>Rain per hour (mm)</span><span>Commute windows use local time</span></div>
    </div>`;
  }

  _styles() {
    return `
      :host{display:block;color:var(--primary-text-color);--rain:#64aef5;--heavy:#e44d5a;--temp:#f2994a;--grid:var(--divider-color,#e5e7eb)}
      ha-card{overflow:hidden;padding:18px 16px 14px;background:var(--ha-card-background,var(--card-background-color,#fff))}
      header{display:flex;align-items:center;justify-content:space-between;margin:0 2px 8px}h2{font-size:var(--ha-font-size-xl,20px);line-height:1.2;font-weight:600;margin:0}header p{font-size:var(--ha-font-size-s,12px);color:var(--secondary-text-color);margin:5px 0 0}header ha-icon{color:var(--rain);--mdc-icon-size:26px}
      .forecast-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 16px;padding:10px 12px;margin:10px 0 14px;border-radius:8px;background:var(--secondary-background-color,rgba(127,127,127,.08));font-size:12px}.summary-row{display:flex;justify-content:space-between;gap:8px}.summary-row span{color:var(--secondary-text-color)}.summary-row strong{font-weight:600;text-align:right}.trip-summary{display:flex;grid-column:1/-1;justify-content:space-between;gap:8px;border-top:1px solid var(--divider-color);padding-top:7px}.trip-risk{color:var(--error-color,#b3261e);font-weight:700}
      .chart-wrap{position:relative;padding-top:24px}.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--secondary-text-color);margin:0 2px 5px}.legend-item{display:flex;align-items:center;gap:6px}.legend-item i{display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--rain)}.legend-item .temp-swatch{height:3px;border-radius:2px;background:var(--temp)}.legend-item .commute-swatch{background:rgba(255,193,7,.2);border:1px solid rgba(255,193,7,.5)}
      .icon-row{position:absolute;left:0;right:0;top:47px;height:18px;pointer-events:none}.forecast-icon{position:absolute;transform:translateX(-50%);--mdc-icon-size:16px;color:var(--secondary-text-color)}
      .chart{display:block;width:100%;height:auto;overflow:visible}.grid{stroke:var(--grid);stroke-width:1;stroke-dasharray:3 4}.axis{fill:var(--secondary-text-color);font:11px var(--paper-font-body1_-_font-family,Arial,sans-serif)}.rain-axis,.temp-axis{font-size:10px}.axis-title{fill:var(--secondary-text-color);font:11px var(--paper-font-body1_-_font-family,Arial,sans-serif)}.time-axis{font-size:10px}.commute{fill:rgba(255,193,7,.12)}.commute.afternoon{fill:rgba(255,193,7,.12)}.rain-bar{fill:var(--rain);opacity:.88}.rain-bar.heavy{fill:var(--heavy);opacity:1}.temperature-line{fill:none;stroke:var(--temp);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.temperature-dot{fill:var(--temp);stroke:var(--card-background-color,#fff);stroke-width:1.5}.heavy-rain-value{fill:#fff;font:700 9px var(--paper-font-body1_-_font-family,Arial,sans-serif);paint-order:stroke;stroke:#9b2530;stroke-width:2px;stroke-linejoin:round}.umbrella-icon{fill:#fff;stroke:#9b2530;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;paint-order:stroke}.umbrella-ribs{fill:none}
      .chart-foot{display:flex;justify-content:space-between;gap:8px;margin:2px 2px 0;color:var(--secondary-text-color);font-size:11px}.message{padding:26px 8px;color:var(--secondary-text-color);font-size:14px}.message.error{color:var(--error-color,#b3261e)}
      @media(max-width:500px){ha-card{padding:14px 10px 12px}.legend{gap:9px;font-size:11px}.chart-foot{font-size:10px}}
    `;
  }
}

if (globalThis.customElements && !customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, WeatherRainSchoolCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD_TAG,
    name: "Weather Rain School Card",
    description: "Hourly rain forecast with school commute windows.",
    documentationURL: "https://github.com/djm300/lovelace-weather-rain-school-card#readme",
    getEntitySuggestion: (hass, entityId) => entityId.startsWith("binary_sensor.") && hass.states?.[entityId]?.attributes?.weather_entity
      ? { config: { type: `custom:${CARD_TAG}`, entity: entityId } }
      : null,
  });
}
