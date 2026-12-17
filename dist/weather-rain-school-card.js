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

export function parseSimulationForecast(simulation, now = new Date()) {
  if (!simulation || typeof simulation !== "object" || Array.isArray(simulation)) {
    throw new Error("Simulation data must be an object with a forecast list.");
  }
  if (!Array.isArray(simulation.forecast) || simulation.forecast.length === 0) {
    throw new Error("Add at least one hourly item to simulation.forecast.");
  }

  const firstHour = new Date(now);
  firstHour.setMinutes(0, 0, 0);
  return simulation.forecast.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`Simulation forecast item ${index + 1} must be an object.`);
    }
    const temperature = safeNumber(item.temperature);
    const precipitation = safeNumber(item.precipitation);
    if (item.temperature != null && temperature === null) {
      throw new Error(`Simulation forecast item ${index + 1} has an invalid temperature.`);
    }
    if (item.precipitation != null && (precipitation === null || precipitation < 0)) {
      throw new Error(`Simulation forecast item ${index + 1} needs a non-negative precipitation amount in mm.`);
    }
    if (temperature === null && precipitation === null) {
      throw new Error(`Simulation forecast item ${index + 1} needs a temperature or precipitation value.`);
    }

    let datetime = new Date(firstHour.getTime() + index * HOUR_MS);
    if (item.datetime != null) {
      const provided = new Date(item.datetime);
      if (!Number.isFinite(provided.getTime())) {
        throw new Error(`Simulation forecast item ${index + 1} has an invalid datetime.`);
      }
      datetime = provided;
    }

    return {
      datetime: datetime.toISOString(),
      temperature,
      precipitation,
      condition: item.condition || "",
    };
  });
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
  static getStubConfig(_hass, entities = [], entitiesFallback = []) {
    const entity = [...entities, ...entitiesFallback].find((item) => item.startsWith("weather.")) || "weather.home";
    return { entity, hours_to_show: DEFAULT_HOURS, heavy_rain_threshold: 2, example_data: false };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { filter: [{ domain: "weather" }] } } },
        { name: "name", selector: { text: {} } },
        {
          name: "hours_to_show",
          default: DEFAULT_HOURS,
          selector: { number: { min: 1, max: 48, step: 1, mode: "slider" } },
        },
        {
          name: "heavy_rain_threshold",
          default: 2,
          selector: { number: { min: 0, max: 50, step: 0.1, mode: "box", unit_of_measurement: "mm/h" } },
        },
        { name: "example_data", default: false, selector: { boolean: {} } },
        {
          type: "expandable",
          name: "commute",
          title: "School commute times",
          flatten: true,
          schema: [
            { name: "morning_start", selector: { time: {} } },
            { name: "morning_end", selector: { time: {} } },
            { name: "afternoon_start", selector: { time: {} } },
            { name: "afternoon_end", selector: { time: {} } },
          ],
        },
        {
          name: "simulation",
          selector: { object: {} },
        },
      ],
      computeLabel: (field) => ({
        name: "Card name",
        hours_to_show: "Forecast hours",
        heavy_rain_threshold: "Heavy rain threshold (mm/hour)",
        example_data: "Use example data",
        morning_start: "Morning start",
        morning_end: "Morning end",
        afternoon_start: "Afternoon start",
        afternoon_end: "Afternoon end",
        simulation: "Simulation data (optional)",
      })[field.name],
      computeHelper: (field) => {
        if (field.name === "example_data") return "Use the bundled 24-hour reference profile to compare the chart with the screenshot. Times shift to start at the current hour.";
        if (field.name === "simulation") return "Optional custom test data object. Add a forecast list with temperature and precipitation values; when set, it replaces live weather data unless example data is enabled.";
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
    if (!entity || !String(entity).startsWith("weather.")) {
      throw new Error("Set entity to a weather entity, for example weather.home");
    }
    this._config = {
      ...config,
      entity,
      hours_to_show: Math.max(1, Math.min(48, Number(config.hours_to_show) || DEFAULT_HOURS)),
      heavy_rain_threshold: Math.max(0, Number(config.heavy_rain_threshold ?? 2)),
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
    const hasCustomSimulation = this._config.simulation !== undefined
      && this._config.simulation !== null
      && this._config.simulation !== "";
    const hasExampleData = Boolean(this._config.example_data);
    const hasSimulation = hasExampleData || hasCustomSimulation;
    const key = hasExampleData
      ? "example-data"
      : hasCustomSimulation
      ? `simulation:${JSON.stringify(this._config.simulation)}`
      : `weather:${this._config.entity}|hourly`;
    if (this._subscriptionKey === key && (hasSimulation || this._unsubscribe || this._loading)) return;
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._subscriptionKey = key;
    this._forecast = [];
    this._error = "";
    const generation = ++this._generation;

    if (hasSimulation) {
      try {
        this._forecast = parseSimulationForecast({ forecast: hasExampleData ? EXAMPLE_FORECAST : this._config.simulation.forecast });
      } catch (error) {
        this._error = error.message || "Invalid simulation data.";
      }
      this._loading = false;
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
      entity_id: this._config.entity,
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

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const state = this._hass?.states?.[this._config.entity];
    const display = this._forecast.slice(0, this._config.hours_to_show);
    const hasCustomSimulation = this._config.simulation !== undefined
      && this._config.simulation !== null
      && this._config.simulation !== "";
    const simulationMode = Boolean(this._config.example_data) || hasCustomSimulation;
    const precipitationUnit = simulationMode ? "mm" : (state?.attributes?.precipitation_unit || "mm");
    const temperatureUnit = state?.attributes?.temperature_unit || this._hass?.config?.unit_system?.temperature || "°C";
    const title = this._config.name || state?.attributes?.friendly_name || "Weather and school rain forecast";
    const simulationLabel = this._config.example_data ? "EXAMPLE DATA" : "SIMULATION";
    const subtitle = display.length
      ? `${simulationMode ? `${simulationLabel} · ` : ""}${display.length} hour forecast${this._config.heavy_rain_threshold > 0 ? ` · Heavy rain ≥ ${this._config.heavy_rain_threshold} mm/h` : ""}`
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
        ${body}
      </ha-card>`;
  }

  _chart(forecast, precipitationUnit, temperatureUnit) {
    const width = Math.max(520, forecast.length * 38);
    const height = 238;
    const pad = { left: 58, right: 58, top: 16, bottom: 34 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const slot = plotWidth / forecast.length;
    const rainValues = forecast.map((item) => precipitationInMillimeters(item.precipitation, precipitationUnit));
    const maxRainValue = Math.max(this._config.heavy_rain_threshold || 0, ...rainValues.filter(Number.isFinite), 1);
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
    const morning = getTimeWindowSegments(forecast, this._config.morning_start, this._config.morning_end);
    const afternoon = getTimeWindowSegments(forecast, this._config.afternoon_start, this._config.afternoon_end);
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
      const isHeavy = this._config.heavy_rain_threshold > 0 && value >= this._config.heavy_rain_threshold;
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
        ${grid}${commuteRects}${bars}${temperatureLine}${dots}${axisTitles}${timeLabels}
      </svg>
      <div class="chart-foot"><span>Rain per hour (mm)</span><span>Commute windows use local time</span></div>
    </div>`;
  }

  _styles() {
    return `
      :host{display:block;color:var(--primary-text-color);--rain:#64aef5;--heavy:#e44d5a;--temp:#f2994a;--grid:var(--divider-color,#e5e7eb)}
      ha-card{overflow:hidden;padding:18px 16px 14px;background:var(--ha-card-background,var(--card-background-color,#fff))}
      header{display:flex;align-items:center;justify-content:space-between;margin:0 2px 8px}h2{font-size:var(--ha-font-size-xl,20px);line-height:1.2;font-weight:600;margin:0}header p{font-size:var(--ha-font-size-s,12px);color:var(--secondary-text-color);margin:5px 0 0}header ha-icon{color:var(--rain);--mdc-icon-size:26px}
      .chart-wrap{position:relative;padding-top:24px}.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--secondary-text-color);margin:0 2px 5px}.legend-item{display:flex;align-items:center;gap:6px}.legend-item i{display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--rain)}.legend-item .temp-swatch{height:3px;border-radius:2px;background:var(--temp)}.legend-item .commute-swatch{background:rgba(255,193,7,.2);border:1px solid rgba(255,193,7,.5)}
      .icon-row{position:absolute;left:0;right:0;top:47px;height:18px;pointer-events:none}.forecast-icon{position:absolute;transform:translateX(-50%);--mdc-icon-size:16px;color:var(--secondary-text-color)}
      .chart{display:block;width:100%;height:auto;overflow:visible}.grid{stroke:var(--grid);stroke-width:1;stroke-dasharray:3 4}.axis{fill:var(--secondary-text-color);font:11px var(--paper-font-body1_-_font-family,Arial,sans-serif)}.rain-axis,.temp-axis{font-size:10px}.axis-title{fill:var(--secondary-text-color);font:11px var(--paper-font-body1_-_font-family,Arial,sans-serif)}.time-axis{font-size:10px}.commute{fill:rgba(255,193,7,.12)}.commute.afternoon{fill:rgba(3,169,244,.1)}.rain-bar{fill:var(--rain);opacity:.88}.rain-bar.heavy{fill:var(--heavy);opacity:1}.temperature-line{fill:none;stroke:var(--temp);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.temperature-dot{fill:var(--temp);stroke:var(--card-background-color,#fff);stroke-width:1.5}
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
    getEntitySuggestion: (_hass, entityId) => entityId.startsWith("weather.")
      ? { config: { type: `custom:${CARD_TAG}`, entity: entityId } }
      : null,
  });
}
