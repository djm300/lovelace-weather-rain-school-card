import test from "node:test";
import assert from "node:assert/strict";
import {
  getTimeWindowSegments,
  parseSimulationForecast,
  precipitationInMillimeters,
  WeatherRainSchoolCard,
} from "../src/weather-rain-school-card.js";

test("precipitation values are normalized to millimeters", () => {
  assert.equal(precipitationInMillimeters(1.25, "mm"), 1.25);
  assert.equal(precipitationInMillimeters(0.1, "in"), 2.54);
  assert.equal(precipitationInMillimeters(null, "mm"), null);
});

test("commute window segments align to hourly forecast intervals", () => {
  const forecast = [
    { datetime: "2026-12-17T07:00:00" },
    { datetime: "2026-12-17T08:00:00" },
    { datetime: "2026-12-17T09:00:00" },
  ];
  const segments = getTimeWindowSegments(forecast, "07:30", "08:15");
  assert.deepEqual(segments.map(({ index, from, to }) => [index, from, to]), [
    [0, 0.5, 1], [1, 0, 0.25],
  ]);
});

test("Home Assistant time-selector values with seconds are accepted", () => {
  const forecast = [{ datetime: "2026-12-17T07:00:00" }];
  assert.deepEqual(getTimeWindowSegments(forecast, "07:30:00", "08:15:00"), [
    { index: 0, from: 0.5, to: 1 },
  ]);
});

test("commute windows that cross midnight are supported", () => {
  const forecast = [
    { datetime: "2026-12-17T23:00:00" },
    { datetime: "2026-12-18T00:00:00" },
    { datetime: "2026-12-18T01:00:00" },
  ];
  const segments = getTimeWindowSegments(forecast, "23:30", "00:30");
  assert.deepEqual(segments.map(({ index, from, to }) => [index, from, to]), [
    [0, 0.5, 1], [1, 0, 0.5],
  ]);
});

test("simulation input becomes an hourly mm and temperature forecast", () => {
  const forecast = parseSimulationForecast({
    forecast: [
      { temperature: 8, precipitation: 0, condition: "cloudy" },
      { temperature: 7, precipitation: 3.2, condition: "rainy" },
    ],
  }, new Date("2026-12-17T12:34:00Z"));

  assert.deepEqual(forecast.map(({ datetime, temperature, precipitation, condition }) => ({
    datetime, temperature, precipitation, condition,
  })), [
    { datetime: "2026-12-17T12:00:00.000Z", temperature: 8, precipitation: 0, condition: "cloudy" },
    { datetime: "2026-12-17T13:00:00.000Z", temperature: 7, precipitation: 3.2, condition: "rainy" },
  ]);
});

test("simulation input rejects invalid hourly precipitation", () => {
  assert.throws(() => parseSimulationForecast({ forecast: [{ temperature: 8, precipitation: -1 }] }), /non-negative/);
});

test("visual editor exposes the card parameters and simulation input", () => {
  const schema = WeatherRainSchoolCard.getConfigForm().schema;
  const fields = schema.flatMap((field) => field.schema || [field]).map((field) => field.name);
  for (const field of ["entity", "name", "hours_to_show", "heavy_rain_threshold", "morning_start", "morning_end", "afternoon_start", "afternoon_end", "simulation"]) {
    assert.ok(fields.includes(field), `missing editor field: ${field}`);
  }
  assert.equal(WeatherRainSchoolCard.getStubConfig({}, ["weather.home"]).entity, "weather.home");
});
