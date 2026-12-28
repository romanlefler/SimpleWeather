import assert from "node:assert/strict";
import test from "node:test";

import { isSunUp, nextSunrise, nextSunset } from "../dist/build/suntimes.js";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function assertNear(actual : Date | null, expected : string, toleranceMs : number) {
    assert.ok(actual, `Expected a time near ${expected}`);
    const diff = Math.abs(actual.getTime() - new Date(expected).getTime());
    assert.ok(diff <= toleranceMs, `${actual.toISOString()} is not within ` +
        `${toleranceMs / MINUTE_MS} min of ${expected}`);
}

// Expected times are Open-Meteo's, which are rounded to the minute
type Case = [ string, number, number, string, string, string ];
const cases : Case[] = [
    [ "New York in winter", 40.7128, -74.0060, "2026-12-28T00:00:00Z", "2026-12-28T12:19Z", "2026-12-28T21:36Z" ],
    [ "New York in summer", 40.7128, -74.0060, "2026-06-21T00:00:00Z", "2026-06-21T09:25Z", "2026-06-21T00:30Z" ],
    // Its day spans midnight UTC
    [ "Honolulu", 21.3069, -157.8583, "2026-12-28T00:00:00Z", "2026-12-28T17:07Z", "2026-12-28T03:58Z" ],
    [ "Pago Pago", -14.2756, -170.7020, "2026-06-21T00:00:00Z", "2026-06-21T17:46Z", "2026-06-21T05:03Z" ],
    [ "Guam", 13.4443, 144.7937, "2026-12-28T00:00:00Z", "2026-12-28T20:42Z", "2026-12-28T08:02Z" ],
    [ "Anchorage in winter", 61.2181, -149.9003, "2026-12-28T00:00:00Z", "2026-12-28T19:15Z", "2026-12-28T00:45Z" ],
    [ "Sydney", -33.8688, 151.2093, "2026-12-28T00:00:00Z", "2026-12-28T18:45Z", "2026-12-28T09:08Z" ]
];

for(const [ name, lat, lon, after, sunrise, sunset ] of cases) {
    test(`sun times match within a minute and a half: ${name}`, () => {
        const afterDate = new Date(after);
        assertNear(nextSunrise(lat, lon, afterDate), sunrise, 1.5 * MINUTE_MS);
        assertNear(nextSunset(lat, lon, afterDate), sunset, 1.5 * MINUTE_MS);
    });
}

test("sun times are the next ones after the given time", () => {
    const sunrise = nextSunrise(40.7128, -74.0060, new Date("2026-12-28T12:30:00Z"));
    assertNear(sunrise, "2026-12-29T12:19Z", 1.5 * MINUTE_MS);
    const sunset = nextSunset(40.7128, -74.0060, new Date("2026-12-28T22:00:00Z"));
    assertNear(sunset, "2026-12-29T21:36Z", 1.5 * MINUTE_MS);
});

test("polar night gives the day the sun returns", () => {
    const after = new Date("2026-12-28T00:00:00Z");
    // Utqiaġvik's sun returns around January 23
    assertNear(nextSunrise(71.2906, -156.7887, after), "2027-01-23T22:00Z", DAY_MS);
    assertNear(nextSunset(71.2906, -156.7887, after), "2027-01-23T23:00Z", DAY_MS);
});

test("polar day gives the first sunset, right before the sunrise after it", () => {
    const after = new Date("2026-06-21T00:00:00Z");
    const sunset = nextSunset(71.2906, -156.7887, after);
    const sunrise = nextSunrise(71.2906, -156.7887, after);
    // Open-Meteo has 09:56 then 11:11, but near the horizon a few minutes is expected
    assertNear(sunset, "2026-08-02T09:56Z", 10 * MINUTE_MS);
    assertNear(sunrise, "2026-08-02T11:11Z", 10 * MINUTE_MS);
    assert.ok(sunset! < sunrise!, "The sun must set before it can rise again");
});

test("no sun times at the pole or without coordinates", () => {
    const after = new Date("2026-12-28T00:00:00Z");
    assert.equal(nextSunrise(90, 0, after), null);
    assert.equal(nextSunset(-90, 0, after), null);
    assert.equal(nextSunrise(NaN, 0, after), null);
    assert.equal(nextSunset(0, undefined as unknown as number, after), null);
});

test("the sun is up between sunrise and sunset, including polar day and night", () => {
    // New York sunrise is about 12:19 and sunset about 21:36
    assert.equal(isSunUp(40.7128, -74.0060, new Date("2026-12-28T12:00:00Z")), false);
    assert.equal(isSunUp(40.7128, -74.0060, new Date("2026-12-28T15:00:00Z")), true);
    assert.equal(isSunUp(40.7128, -74.0060, new Date("2026-12-28T22:00:00Z")), false);
    // Utqiaġvik at noon in polar night and at midnight in polar day
    assert.equal(isSunUp(71.2906, -156.7887, new Date("2026-12-28T22:00:00Z")), false);
    assert.equal(isSunUp(71.2906, -156.7887, new Date("2026-06-21T10:00:00Z")), true);
    assert.equal(isSunUp(90, 0, new Date("2026-12-28T00:00:00Z")), null);
});
