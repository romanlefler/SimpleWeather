import assert from "node:assert/strict";
import test from "node:test";

import { parseFixture } from "./run-gjs.ts";

function hour(date : string, gIconName : string, conditionText : string, temp : number,
    precipChancePercent : number) {
    return { date, gIconName, conditionText, temp, tempMin: null, tempMax: null, precipChancePercent };
}

test("NWS parses its gridpoint forecast and station observation into Weather", () => {
    const { hourForecast, ...snapshot } = parseFixture("nws") as any;

    assert.deepStrictEqual(snapshot, {
        modelKeys: [
            "cloudCover", "condit", "conditionText", "feelsLike", "forecast",
            "gIconName", "gusts", "hourForecast", "humidity", "isNight", "loc",
            "observedAt", "precipitation", "pressure", "providerName",
            "sunEventCountdown", "sunrise", "sunset", "temp", "uvIndex", "wind",
            "windDir", "windSpeedAndDir"
        ],
        // The station's snow wins over its overcast sky and the forecast
        condit: "snowy",
        tempFahrenheit: 32,
        gIconName: "weather-snow",
        isNight: true,
        observedAt: "2099-01-01T11:51:00.000Z",
        sunrise: "2099-01-01T12:20:00.000Z",
        sunset: "2099-01-01T21:40:00.000Z",
        forecast: [
            {
                date: "2099-01-01T00:00:00.000Z", gIconName: "weather-storm",
                // NWS's own low and high, rather than the hours left in the day
                conditionText: "Stormy", temp: null, tempMin: 32, tempMax: 59,
                precipChancePercent: 80
            },
            // January 3rd only has 5 hours, so it's left out
            {
                // Without NWS's high, it's the highest hourly temperature
                date: "2099-01-02T00:00:00.000Z", gIconName: "weather-snow",
                conditionText: "Snowy", temp: null, tempMin: 41, tempMax: 50,
                precipChancePercent: 80
            }
        ],
        feelsLikeFahrenheit: 23,
        windMph: 5,
        // The station has no gusts, so they're the forecast's
        gustsMph: 20,
        // The direction isn't taken from the forecast since the speed is the station's
        windDirectionDegrees: null,
        humidityPercent: 80,
        pressureInHg: 30.000097448934543,
        uvIndex: null,
        precipitationInches: 0.1,
        precipForecast: null,
        providerName: "NWS",
        locationName: "Test location",
        windSpeedAndDirection: "5 mph",
        cloudCoverPercent: 95,
        conditionText: "Snowy",
        sunEventCountdownType: "Countdown"
    });

    assert.equal(hourForecast.length, 28);
    assert.deepStrictEqual(hourForecast.slice(0, 4), [
        // A slight chance of rain isn't enough to show it
        hour("2099-01-01T12:00:00.000Z", "weather-overcast", "Cloudy", 41, 10),
        hour("2099-01-01T13:00:00.000Z", "weather-showers-scattered", "Rainy", 41, 40),
        hour("2099-01-01T14:00:00.000Z", "weather-storm", "Stormy", 50, 40),
        hour("2099-01-01T15:00:00.000Z", "weather-clear", "Sunny", 50, 80)
    ]);
});

test("NWS uses the forecast for current conditions without an observation", () => {
    const snapshot = parseFixture("nws", "nws-no-observation");

    assert.equal(snapshot.condit, "cloudy");
    assert.equal(snapshot.gIconName, "weather-overcast");
    assert.equal(snapshot.observedAt, "2099-01-01T12:00:00.000Z");
    assert.equal(snapshot.tempFahrenheit, 41);
    assert.equal(snapshot.feelsLikeFahrenheit, 35.6);
    assert.equal(snapshot.windMph, 10);
    assert.equal(snapshot.windDirectionDegrees, 200);
    assert.equal(snapshot.gustsMph, 20);
    assert.equal(snapshot.humidityPercent, 70);
    assert.equal(snapshot.pressureInHg, null);
    assert.equal(snapshot.precipitationInches, null);
});
