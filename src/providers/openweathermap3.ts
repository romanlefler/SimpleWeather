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

const ENDPOINT = "https://api.openweathermap.org/data/3.0/onecall";
export const OPENWEATHERMAP3_NAME = "OpenWeatherMap 3.0";

export class OpenWeatherMap3 implements Provider {

    readonly #soup : LibSoup;
    readonly #config : Config;

    readonly nameKey = OPENWEATHERMAP3_NAME;

    constructor(soup : LibSoup, config : Config) {
        this.#soup = soup;
        this.#config = config;
    }

    async #requestWeatherJson(loc : Location) : Promise<any> {

        const coords = await loc.latLon();

        const key = this.#config.getApiKeys().get(OPENWEATHERMAP_API_KEY) ?? "";
        const params : Record<string, string> = {
            lat: String(coords.lat),
            lon: String(coords.lon),
            units: "imperial",
            exclude: "alerts",
            appid: key
        };

        return fetchOneCallJson(this.#soup, ENDPOINT, params, this.nameKey);
    }

    async fetchWeather() : Promise<Weather> {
        const loc = this.#config.getMainLocation();
        const key = this.#config.getApiKeys().get(OPENWEATHERMAP_API_KEY) ?? "";
        const [ body, airQuality ] = await Promise.all([
            this.#requestWeatherJson(loc),
            fetchAirQuality(this.#soup, loc, key, this.nameKey)
        ]);
        return { ...this.parseWeatherJson(body, loc), airQuality };
    }

    parseWeatherJson(body : any, loc : Location, now? : Date) : Omit<Weather, "airQuality"> {
        // The shared parser takes records in the shape of a 3.0 response
        return parseOneCall(body, loc, this.nameKey, now);
    }

}
