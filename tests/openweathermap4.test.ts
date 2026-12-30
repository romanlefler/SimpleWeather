import assert from "node:assert/strict";
import test from "node:test";

import { parseFixture } from "./run-gjs.ts";

test("OpenWeatherMap 4.0 parses its JSON responses into Weather", () => {
    assert.deepStrictEqual(parseFixture("openweathermap4"), {
        modelKeys: [
            "cloudCover", "condit", "conditionText", "feelsLike", "forecast",
            "gIconName", "gusts", "hourForecast", "humidity", "isNight", "loc",
            "observedAt", "precipForecast", "precipitation", "pressure", "providerName",
            "sunEventCountdown", "sunrise", "sunset", "temp", "uvIndex", "wind",
            "windDir", "windSpeedAndDir"
        ],
        condit: "clear",
        tempFahrenheit: 72,
        // 7:00 in New York, before sunrise, even though the fixture's icons say otherwise
        gIconName: "weather-clear-night",
        isNight: true,
        observedAt: "2099-01-01T12:00:00.000Z",
        sunrise: "2099-01-01T12:20:00.000Z",
        sunset: "2099-01-01T21:39:00.000Z",
        forecast: [
            {
                date: "2099-01-01T17:00:00.000Z", gIconName: "weather-snow",
                conditionText: "Snowy", temp: null, tempMin: 50, tempMax: 70,
                precipChancePercent: 10
            },
            {
                date: "2099-01-02T17:00:00.000Z", gIconName: "weather-showers-scattered",
                conditionText: "Rainy", temp: null, tempMin: 51, tempMax: 65,
                precipChancePercent: 80
            }
        ],
        hourForecast: [
            {
                date: "2099-01-01T12:00:00.000Z", gIconName: "weather-clear-night",
                conditionText: "Clear", temp: 72, tempMin: null, tempMax: null,
                precipChancePercent: 20
            },
            {
                date: "2099-01-01T13:00:00.000Z", gIconName: "weather-few-clouds",
                conditionText: "Cloudy", temp: 68, tempMin: null, tempMax: null,
                precipChancePercent: 70
            }
        ],
        feelsLikeFahrenheit: 70,
        windMph: 12,
        gustsMph: 20,
        windDirectionDegrees: 225,
        humidityPercent: 55,
        pressureInHg: 29.53,
        uvIndex: 5,
        precipitationInches: 1.0000005399999998,
        precipForecast: null,
        providerName: "OpenWeatherMap 4.0",
        locationName: "Test location",
        windSpeedAndDirection: "225°, 12 mph",
        cloudCoverPercent: 10,
        conditionText: "Clear",
        sunEventCountdownType: "Countdown"
    });
});
