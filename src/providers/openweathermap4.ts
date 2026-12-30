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

import { Config } from "../config.js";
import { LibSoup } from "../libsoup.js";
import { Weather } from "../weather.js";
import { Provider } from "./provider.js";
import { Location } from "../location.js";
import { OPENWEATHERMAP_API_KEY, fetchAirQuality, fetchOneCallJson, parseOneCall } from "./openweathermap.js";

const ENDPOINT = "https://api.openweathermap.org/data/4.0/onecall";
export const OPENWEATHERMAP4_NAME = "OpenWeatherMap 4.0";

const HOUR_SECS = 60 * 60;
const DAY_SECS = 24 * HOUR_SECS;

/**
 * Responses from the One Call 4.0 endpoints. The hourly timeline only gives
 * 20 hours per request so it takes more than one.
 */
export interface OneCall4Responses {
    current : any;
    hourlyPages : any[];
    daily : any;
}

export class OpenWeatherMap4 implements Provider {

    readonly #soup : LibSoup;
    readonly #config : Config;

    readonly nameKey = OPENWEATHERMAP4_NAME;

    constructor(soup : LibSoup, config : Config) {
        this.#soup = soup;
        this.#config = config;
    }

    async #requestWeatherJson(loc : Location) : Promise<OneCall4Responses> {

        const coords = await loc.latLon();

        const key = this.#config.getApiKeys().get(OPENWEATHERMAP_API_KEY) ?? "";
        const params : Record<string, string> = {
            lat: String(coords.lat),
            lon: String(coords.lon),
            units: "imperial",
            appid: key
        };
        const request = (path : string, extraParams : Record<string, string> = { }) =>
            fetchOneCallJson(this.#soup, `${ENDPOINT}/${path}`, { ...params, ...extraParams }, this.nameKey);

        const [ current, firstHours ] = await Promise.all([
            request("current"),
            request("timeline/1h")
        ]);

        // Days are labeled with midnight UTC of the location's date and by default
        // start at today's UTC date, which skips the location's today
        const today = Math.floor((current.data[0].dt + current.timezone_offset) / DAY_SECS) * DAY_SECS;
        const nextHour = firstHours.data.at(-1).dt + HOUR_SECS;
        // Follow pages with start rather than the next link since it uses HTTP
        const [ daily, moreHours ] = await Promise.all([
            request("timeline/1day", { start: String(today) }),
            request("timeline/1h", { start: String(nextHour) })
        ]);

        return { current, hourlyPages: [ firstHours, moreHours ], daily };
    }

    async fetchWeather() : Promise<Weather> {
        const loc = this.#config.getMainLocation();
        const key = this.#config.getApiKeys().get(OPENWEATHERMAP_API_KEY) ?? "";
        const [ responses, airQuality ] = await Promise.all([
            this.#requestWeatherJson(loc),
            fetchAirQuality(this.#soup, loc, key, this.nameKey)
        ]);
        return { ...this.parseWeatherJson(responses, loc), airQuality };
    }

    parseWeatherJson(responses : OneCall4Responses, loc : Location, now? : Date) : Omit<Weather, "airQuality"> {
        // Move days from midnight UTC to midday at the location like 3.0 so
        // they don't show as the day before west of UTC
        const offset = responses.daily.timezone_offset;
        const daily = responses.daily.data.map((d : any) => ({ ...d, dt: d.dt + DAY_SECS / 2 - offset }));

        return parseOneCall({
            lat: responses.current.lat,
            lon: responses.current.lon,
            current: responses.current.data[0],
            hourly: responses.hourlyPages.flatMap(p => p.data),
            daily
        }, loc, this.nameKey, now);
    }

}
