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

import { IDetails } from "./details.js";
import { Location } from "./location.js";
import { AirQuality, Direction, Percentage, Pressure, RainMeasurement, RainRate, Speed, SpeedAndDir, Temp, GettextKey, Countdown } from "./units.js";

export interface Weather extends IDetails {

    condit : Condition;

    temp : Temp;

    gIconName : string;

    isNight : boolean;

    observedAt : Date;

    sunset : Date;

    sunrise : Date;

    // each item is 1 day apart
    forecast : Forecast[];

    // each item is 1 hour apart
    hourForecast : Forecast[];

    feelsLike : Temp;

    wind : Speed | null;

    gusts : Speed | null;

    windDir : Direction | null,

    humidity: Percentage | null;

    pressure : Pressure | null;

    uvIndex : number | null;

    airQuality : AirQuality | null;

    precipitation : RainMeasurement | null;

    precipForecast? : PrecipitationForecast;

    providerName : string;

    loc : Location;

    windSpeedAndDir : SpeedAndDir | null;

    cloudCover : Percentage | null;

    conditionText : GettextKey;

    sunEventCountdown : Countdown;

}

export interface Forecast {

    date : Date;

    gIconName : string;

    conditionText? : GettextKey;

    temp? : Temp;

    tempMin? : Temp;

    tempMax? : Temp;

    // Should be 0 - 100
    precipChancePercent : number;
}

export interface PrecipitationForecast {

    /* The timestamp of `levels[0]`. Close to, but not guaranteed to be, "now"/observedAt. */
    start : Date;

    /* Space between levels in minutes. */
    intervalMin : number;

    /* Rain intensity every `intervalMin` minutes, where `levels[0]` is at `start`. */
    levels : RainRate[];
}

export enum Condition {
    CLEAR = "clear",
    CLOUDY = "cloudy",
    RAINY = "rainy",
    SNOWY = "snowy",
    STORMY = "stormy",
    WINDY = "windy"
}

// Fake gettext to trick xgettext
export function _g(s : string) : string {
    return s;
}
// This is done like this so that xgettext understands it
export function gettextCondit(condit : Condition, isNight : boolean) : GettextKey {
    switch(condit) {
        case Condition.CLEAR:
            return new GettextKey(isNight ? _g("Clear") : _g("Sunny"));
        case Condition.CLOUDY:
            return new GettextKey(_g("Cloudy"));
        case Condition.RAINY:
            return new GettextKey(_g("Rainy"));
        case Condition.SNOWY:
            return new GettextKey(_g("Snowy"));
        case Condition.STORMY:
            return new GettextKey(_g("Stormy"));
        case Condition.WINDY:
            return new GettextKey(_g("Windy"));
        default:
            throw new Error(`Unknown condition: ${condit}`);
    }
}
