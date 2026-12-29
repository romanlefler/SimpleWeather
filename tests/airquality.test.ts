import assert from "node:assert/strict";
import test from "node:test";

import {
    airQualityOrNull,
    europeanAqiFromConcentration,
    toUgm3,
    usAqiFromConcentration
} from "../dist/build/airQuality.js";
import { airQualityFromConcentrations, parseAirQualityFixture } from "./run-gjs.ts";

function near(actual: number | null, expected: number, tolerance = 0.01) {
    assert.ok(actual !== null && Math.abs(actual - expected) <= tolerance,
        `expected ${actual} to be within ${tolerance} of ${expected}`);
}

test("US AQI matches the EPA breakpoints for PM2.5", () => {
    const cases: [ number, number ][] = [
        [ 0, 0 ], [ 4.5, 25 ], [ 9, 50 ], [ 35.5, 100 ], [ 55.5, 150 ],
        [ 125.5, 200 ], [ 225.5, 300 ], [ 325.5, 500 ]
    ];
    for(const [ ugm3, aqi ] of cases) near(usAqiFromConcentration("pm2_5", ugm3), aqi);
});

test("US AQI converts gases from µg/m³ to the EPA's ppb and ppm", () => {
    // 55 ppb of ozone, 54 ppb of NO2, and 4.5 ppm of CO are each the top of Good
    near(usAqiFromConcentration("o3", 55 * 48.00 / 24.45), 50);
    near(usAqiFromConcentration("no2", 54 * 46.01 / 24.45), 50);
    near(usAqiFromConcentration("co", 4.5 * 1000 * 28.01 / 24.45), 50);
});

test("US AQI keeps rising past 500 and never goes below 0", () => {
    assert.ok(usAqiFromConcentration("pm2_5", 425.5) > 500);
    assert.equal(usAqiFromConcentration("pm10", -1), 0);
});

test("European AQI matches the EEA's 2024 bands", () => {
    near(europeanAqiFromConcentration("pm2_5", 5), 20);
    near(europeanAqiFromConcentration("pm2_5", 15), 40);
    near(europeanAqiFromConcentration("pm2_5", 140), 100);
    near(europeanAqiFromConcentration("no2", 60), 60);
    near(europeanAqiFromConcentration("o3", 180), 100);
    assert.ok(europeanAqiFromConcentration("pm10", 400)! > 100);
    assert.equal(europeanAqiFromConcentration("co", 1000), null);
});

test("concentrations convert to µg/m³ from the units providers use", () => {
    near(toUgm3("pm2_5", 8, "\u03BCg/m3")!, 8);
    near(toUgm3("pm2_5", 8, "\u00B5g/m\u00B3")!, 8);
    near(toUgm3("co", 0.5, "mg/m3")!, 500);
    near(toUgm3("no2", 10, "ppb")!, 10 * 46.01 / 24.45);
    near(toUgm3("co", 1, "ppm")!, 1000 * 28.01 / 24.45);
    near(toUgm3("co", 1000, "ppb")!, 1000 * 28.01 / 24.45);
    assert.equal(toUgm3("pm10", 3, "ppb"), null);
    assert.equal(toUgm3("o3", 1, "furlongs"), null);
});

test("a failed air quality request gives null so the weather still shows", async () => {
    const warn = console.warn;
    console.warn = () => { };
    try {
        assert.equal(await airQualityOrNull(Promise.reject(new Error("503")), "Test"), null);
    } finally {
        console.warn = warn;
    }
    assert.equal(await airQualityOrNull(Promise.resolve(42), "Test"), 42);
});

test("air quality is the worst pollutant's index on either scale", () => {
    // PM2.5 is worst on both scales, ahead of ozone at 27.78 US and 20 European
    assert.deepStrictEqual(airQualityFromConcentrations({ pm2_5: 8, o3: 60, co: null }), {
        usAqi: 44.44,
        europeanAqi: 26,
        usDisplay: "44",
        europeanDisplay: "26"
    });
});

test("air quality without any European pollutants shows an em dash in European AQI", () => {
    assert.deepStrictEqual(airQualityFromConcentrations({ co: 500 }), {
        usAqi: 4.85,
        europeanAqi: null,
        usDisplay: "5",
        europeanDisplay: "\u2014"
    });
    assert.equal(airQualityFromConcentrations({ pm2_5: null }), null);
});

test("Open-Meteo air quality is computed from its concentrations", () => {
    assert.deepStrictEqual(parseAirQualityFixture("openmeteo", "openmeteo-air"), {
        usAqi: 45,
        europeanAqi: 26.2,
        usDisplay: "45",
        europeanDisplay: "26"
    });
    assert.equal(parseAirQualityFixture("openmeteo", "openmeteo-air-missing"), null);
});

test("OpenWeatherMap air quality is computed from its concentrations", () => {
    assert.deepStrictEqual(parseAirQualityFixture("openweathermap", "openweathermap-air"), {
        usAqi: 100,
        europeanAqi: 51.71,
        usDisplay: "100",
        europeanDisplay: "52"
    });
});

test("QWeather air quality is computed from concentrations even where it gives the US EPA's index", () => {
    // QWeather's own sub-index for this PM2.5 is 46, from the EPA's breakpoints before 2024
    assert.deepStrictEqual(parseAirQualityFixture("qweather", "qweather-air"), {
        usAqi: 53.77,
        europeanAqi: 39.08,
        usDisplay: "54",
        europeanDisplay: "39"
    });
});

test("QWeather air quality is computed from concentrations elsewhere", () => {
    assert.deepStrictEqual(parseAirQualityFixture("qweather", "qweather-air-local"), {
        usAqi: 100,
        europeanAqi: 51.71,
        usDisplay: "100",
        europeanDisplay: "52"
    });
    assert.equal(parseAirQualityFixture("qweather", "qweather-air-missing"), null);
});
