import test from "node:test";
import assert from "node:assert/strict";
import {
  getTimeWindowSegments,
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

test("visual editor exposes the card parameters and example data switch", () => {
  const schema = WeatherRainSchoolCard.getConfigForm().schema;
  const fields = schema.flatMap((field) => field.schema || [field]).map((field) => field.name);
  for (const field of ["entity", "name", "hours_to_show", "heavy_rain_threshold", "example_data", "morning_start", "morning_end", "afternoon_start", "afternoon_end"]) {
    assert.ok(fields.includes(field), `missing editor field: ${field}`);
  }
  assert.equal(WeatherRainSchoolCard.getStubConfig({}, ["weather.home"]).entity, "weather.home");
});
