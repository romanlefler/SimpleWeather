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

/*
    Indices are interpolated between breakpoints the same way as Open-Meteo:
    https://github.com/open-meteo/open-meteo/blob/main/Sources/App/Helper/AirQuality.swift
*/

export type Pollutant = "pm2_5" | "pm10" | "o3" | "no2" | "so2" | "co";

export const POLLUTANTS : readonly Pollutant[] = Object.freeze([
    "pm2_5", "pm10", "o3", "no2", "so2", "co"
]);

/**
 * Value of each pollutant, missing for any the source didn't give.
 */
export type PollutantValues = Partial<Record<Pollutant, number>>;

// Converts µg/m³ to the units of the US breakpoints at 25 °C: ppb for gases and ppm for CO
const US_UNIT_PER_UGM3 : Record<Pollutant, number> = {
    pm2_5: 1,
    pm10: 1,
    o3: 24.45 / 48.00,
    no2: 24.45 / 46.01,
    so2: 24.45 / 64.07,
    co: 24.45 / 28.01 / 1000
};

// The concentration at the start of each category, then the end of the last
// https://aqs.epa.gov/aqsweb/documents/codetables/aqi_breakpoints.html
const US_BREAKPOINTS : Record<Pollutant, number[]> = {
    pm2_5: [ 0, 9, 35.5, 55.5, 125.5, 225.5, 325.5 ],
    pm10: [ 0, 55, 155, 255, 355, 425, 605 ],
    // 8-hour ozone stops at 200 ppb so the 1-hour scale's end is used
    o3: [ 0, 55, 70, 85, 105, 200, 605 ],
    no2: [ 0, 54, 100, 360, 650, 1250, 2050 ],
    so2: [ 0, 35, 75, 185, 305, 605, 1005 ],
    co: [ 0, 4.5, 9.5, 12.5, 15.5, 30.5, 50.5 ]
};

// In µg/m³ as revised by the EEA in 2024. CO isn't part of the European index.
const EUROPEAN_BREAKPOINTS : Partial<Record<Pollutant, number[]>> = {
    pm2_5: [ 0, 5, 15, 50, 90, 140 ],
    pm10: [ 0, 15, 45, 120, 195, 270 ],
    o3: [ 0, 60, 100, 120, 160, 180 ],
    no2: [ 0, 10, 25, 60, 100, 150 ],
    so2: [ 0, 20, 40, 125, 190, 275 ]
};

/**
 * Gets the fractional index of a value in ascending breakpoints,
 * extrapolating past the last one.
 */
function position(breakpoints : number[], value : number) : number {
    const last = breakpoints.length - 1;
    let i = 1;
    while(i < last && value >= breakpoints[i]) i++;
    const lo = breakpoints[i - 1];
    const pos = i - 1 + (value - lo) / (breakpoints[i] - lo);
    return Math.max(pos, 0);
}

function valueAt(breakpoints : number[], pos : number) : number {
    const i = Math.min(Math.floor(pos), breakpoints.length - 2);
    const lo = breakpoints[i];
    return lo + (pos - i) * (breakpoints[i + 1] - lo);
}

// US categories are 50 wide until 200, then 100, then 200
function usScale(pos : number) : number {
    if(pos <= 4) return pos * 50;
    if(pos <= 5) return pos * 100 - 200;
    return pos * 200 - 700;
}

function usUnscale(aqi : number) : number {
    if(aqi <= 200) return aqi / 50;
    if(aqi <= 300) return (aqi + 200) / 100;
    return (aqi + 700) / 200;
}

/**
 * Gets a pollutant's US AQI from its concentration in µg/m³.
 */
export function usAqiFromConcentration(p : Pollutant, ugm3 : number) : number {
    return usScale(position(US_BREAKPOINTS[p], ugm3 * US_UNIT_PER_UGM3[p]));
}

/**
 * Gets a pollutant's concentration in µg/m³ from its US AQI.
 */
export function concentrationFromUsAqi(p : Pollutant, aqi : number) : number {
    return valueAt(US_BREAKPOINTS[p], usUnscale(aqi)) / US_UNIT_PER_UGM3[p];
}

/**
 * Gets a pollutant's European AQI from its concentration in µg/m³,
 * or null if it isn't part of the European index.
 */
export function europeanAqiFromConcentration(p : Pollutant, ugm3 : number) : number | null {
    const breakpoints = EUROPEAN_BREAKPOINTS[p];
    if(!breakpoints) return null;
    return position(breakpoints, ugm3) * 20;
}

/**
 * Converts a concentration to µg/m³.
 * @returns The concentration, or null if the unit isn't known.
 */
export function toUgm3(p : Pollutant, value : number, unit : string) : number | null {
    // µ is sometimes U+00B5 and sometimes U+03BC
    const u = unit.toLowerCase().replace(/\u00B5/g, "\u03BC").replace(/[\s³3]/g, "");
    const isGas = p !== "pm2_5" && p !== "pm10";
    const ppbPerUgm3 = US_UNIT_PER_UGM3[p] * (p === "co" ? 1000 : 1);
    switch(u) {
        case "\u03BCg/m":
        case "ug/m":
            return value;
        case "mg/m":
            return value * 1000;
        case "ppb":
            return isGas ? value / ppbPerUgm3 : null;
        case "ppm":
            return isGas ? value * 1000 / ppbPerUgm3 : null;
        default:
            return null;
    }
}

/**
 * Waits for an air quality request, giving null if it fails
 * so the weather can still be shown.
 */
export async function airQualityOrNull<T>(request : Promise<T | null>, providerName : string) : Promise<T | null> {
    try {
        return await request;
    } catch(e) {
        console.warn(`SimpleWeather couldn't get air quality from ${providerName}: ${e}`);
        return null;
    }
}
