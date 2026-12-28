/*
    Copyright 2026 Roman Lefler

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

// This file is necessary because not all providers provide a sunrise/sunset
// time, specifically NWS.
// Additionally, I have experimentally found OpenWeatherMap's implementation
// to be flawed and while it can be corrected to be a reasonable time, it
// makes more sense to just use this implementation as long we need it anyway,
// especially if they change it or fix it in the future.

// This file has unit tests and is verified to line up with
// Open-Meteo's predictions within expected precision

// Sunrise and sunset calculated with NOAA's solar calculator equations
// https://gml.noaa.gov/grad/solcalc/calcdetails.html

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
// JD of the Unix epoch
const UNIX_EPOCH_JD = 2440587.5;
const J2000_JD = 2451545;

// The top of the sun touching the horizon, with standard refraction
const ZENITH_DEG = 90.833;

// Polar day and night can last up to half a year
const MAX_SEARCH_DAYS = 366;

const rad = (deg : number) => deg * Math.PI / 180;
const deg = (r : number) => r * 180 / Math.PI;

interface SunPosition {
    // Declination in degrees
    decl : number;
    // Equation of time in minutes
    eqTime : number;
}

function sunPosition(ms : number) : SunPosition {
    const jd = ms / DAY_MS + UNIX_EPOCH_JD;
    // Julian centuries since J2000
    const t = (jd - J2000_JD) / 36525;

    const meanLong = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
    const meanAnom = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    const eccent = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const center = Math.sin(rad(meanAnom)) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
        Math.sin(rad(2 * meanAnom)) * (0.019993 - 0.000101 * t) +
        Math.sin(rad(3 * meanAnom)) * 0.000289;
    const omega = 125.04 - 1934.136 * t;
    const appLong = meanLong + center - 0.00569 - 0.00478 * Math.sin(rad(omega));
    const meanObliq = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
    const obliq = meanObliq + 0.00256 * Math.cos(rad(omega));

    const decl = deg(Math.asin(Math.sin(rad(obliq)) * Math.sin(rad(appLong))));

    const y = Math.tan(rad(obliq / 2)) ** 2;
    const l0 = rad(meanLong);
    const m = rad(meanAnom);
    const eqTime = 4 * deg(
        y * Math.sin(2 * l0) -
        2 * eccent * Math.sin(m) +
        4 * eccent * y * Math.sin(m) * Math.cos(2 * l0) -
        0.5 * y * y * Math.sin(4 * l0) -
        1.25 * eccent * eccent * Math.sin(2 * m)
    );

    return { decl, eqTime };
}

/**
 * Hour angle of sunrise in degrees, or NaN if the sun doesn't cross the horizon.
 */
function sunriseHourAngle(lat : number, decl : number) : number {
    const cosHa = Math.cos(rad(ZENITH_DEG)) / (Math.cos(rad(lat)) * Math.cos(rad(decl))) -
        Math.tan(rad(lat)) * Math.tan(rad(decl));
    if(!(cosHa >= -1 && cosHa <= 1)) return NaN;
    return deg(Math.acos(cosHa));
}

/**
 * Sunrise or sunset around the solar noon that follows midnight UTC on the given day,
 * or null if the sun stays up or down all day.
 */
function sunEvent(dayMs : number, lat : number, lon : number, rising : boolean) : number | null {
    const noonMs = dayMs + (720 - 4 * lon) * MINUTE_MS;
    // When polar day ends the sun first dips below the horizon around midnight, where
    // its position can differ enough from noon's that only starting there finds it
    const midnightMs = noonMs + (rising ? -DAY_MS : DAY_MS) / 2;
    return refineSunEvent(noonMs, dayMs, lat, lon, rising) ??
        refineSunEvent(midnightMs, dayMs, lat, lon, rising);
}

function refineSunEvent(startMs : number, dayMs : number, lat : number, lon : number,
    rising : boolean) : number | null {
    // Refine with the sun's position at each estimate since it moves throughout the day
    let estimate = startMs;
    for(let i = 0; i < 3; i++) {
        const { decl, eqTime } = sunPosition(estimate);
        const ha = sunriseHourAngle(lat, decl);
        if(Number.isNaN(ha)) return null;
        // Minutes after midnight UTC, where longitude is positive to the east
        const noonMin = 720 - 4 * lon - eqTime;
        const eventMin = noonMin + (rising ? -4 : 4) * ha;
        estimate = dayMs + eventMin * MINUTE_MS;
    }
    return estimate;
}

function nextSunEvent(lat : number, lon : number, after : Date, rising : boolean) : Date | null {
    if(!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    const afterMs = after.getTime();
    // Start the day before since a day's events can fall on either side of UTC midnight
    const firstDayMs = Math.floor(afterMs / DAY_MS) * DAY_MS - DAY_MS;
    for(let i = 0; i <= MAX_SEARCH_DAYS; i++) {
        const event = sunEvent(firstDayMs + i * DAY_MS, lat, lon, rising);
        if(event !== null && event > afterMs) return new Date(event);
    }
    return null;
}

/**
 * The first sunrise after a time. During polar night this is the day the sun returns.
 * @param lat Latitude in degrees, positive to the north.
 * @param lon Longitude in degrees, positive to the east.
 * @returns The sunrise, or null if there isn't one within a year (such as at the poles).
 */
export function nextSunrise(lat : number, lon : number, after : Date) : Date | null {
    return nextSunEvent(lat, lon, after, true);
}

/**
 * The first sunset after a time. During polar day this is the day the sun first sets.
 * @param lat Latitude in degrees, positive to the north.
 * @param lon Longitude in degrees, positive to the east.
 * @returns The sunset, or null if there isn't one within a year (such as at the poles).
 */
export function nextSunset(lat : number, lon : number, after : Date) : Date | null {
    return nextSunEvent(lat, lon, after, false);
}

/**
 * Whether the sun is up at a time, which is when the next sun event is a sunset.
 * This way it always agrees with nextSunrise and nextSunset.
 * @param lat Latitude in degrees, positive to the north.
 * @param lon Longitude in degrees, positive to the east.
 * @returns Whether the sun is up, or null if it doesn't rise or set within a year.
 */
export function isSunUp(lat : number, lon : number, at : Date) : boolean | null {
    const sunrise = nextSunrise(lat, lon, at);
    const sunset = nextSunset(lat, lon, at);
    if(sunrise === null || sunset === null) return null;
    return sunset < sunrise;
}
