/*
    Copyright 2025 Roman Lefler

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
import { OpenMeteo } from "./openmeteo.js";
import { OPENWEATHERMAP_API_KEY } from "./openweathermap.js";
import { OPENWEATHERMAP3_NAME, OpenWeatherMap3 } from "./openweathermap3.js";
import { OPENWEATHERMAP4_NAME, OpenWeatherMap4 } from "./openweathermap4.js";
import { QWeather } from "./qweather.js";
import { NWS_NAME, Nws } from "./nws.js";

export interface Provider {

    readonly nameKey: string;

    fetchWeather(): Promise<Weather>;

}

export function createProvider(soup : LibSoup, config : Config) {
    const id = config.getWeatherProvider();
    switch(id) {
        case 1:
            return new OpenMeteo(soup, config);
        case 2:
            return new OpenWeatherMap3(soup, config);
        case 3:
            return new QWeather(soup, config);
        case 4:
            return new OpenWeatherMap4(soup, config);
        case 5:
            return new Nws(soup, config);
        default:
            throw new Error("Invalid weather provider ID.");
    }
}

export const WeatherProviderKeys : readonly string[] = Object.freeze([
    "Open-Meteo", OPENWEATHERMAP3_NAME, "QWeather", OPENWEATHERMAP4_NAME, NWS_NAME
]);

/**
 * Keys used by the api-keys setting.
 */
export const WeatherProviderApiKeys : readonly string[] = Object.freeze([
    "Open-Meteo", OPENWEATHERMAP_API_KEY, "QWeather", OPENWEATHERMAP_API_KEY, NWS_NAME
]);

/**
 * Indices of the providers listed in Preferences, in the order they're listed.
 * OpenWeatherMap 3.0 still works, but it's only listed for anyone already using it.
 */
export function listedProviders(currentIndex : number) : number[] {
    const listed = [ 0, 4, 3, 2 ];
    // Put 3.0 right above 4.0
    if(currentIndex === 1) listed.splice(listed.indexOf(3), 0, 1);
    return listed;
}

export function provRequiresKey(index : number) : boolean {
    const v : Record<string, boolean> = {
        0: false,
        1: true,
        2: true,
        3: true,
        4: false
    };
    const ret = v[index];
    if(typeof ret !== "boolean") throw new Error("Invalid argument.");
    return ret;
}

export function provRequiresHost(index : number) : boolean {
    const v : Record<string, boolean> = {
        0: false,
        1: false,
        2: true,
        3: false,
        4: false
    };
    const ret = v[index];
    if(typeof ret !== "boolean") throw new Error("Invalid argument.");
    return ret;
}
