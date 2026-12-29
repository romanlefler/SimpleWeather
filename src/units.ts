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

import { Config } from "./config.js";
import { UnitError } from "./errors.js";
import { displayDirection, displayPressure, displayRainMeasurement, displayRainRate, displaySpeed, displayTemp } from "./lang.js";
import { gettext as _g } from "./gettext.js";
import { concentrationFromUsAqi, europeanAqiFromConcentration, Pollutant, PollutantValues, usAqiFromConcentration } from "./airQuality.js";

/*
    The measures are classes.
    This is to make it harder to make unit mistakes.
    There is also a Displayable interface to abstract displaying them.
*/

export interface Displayable {
    display : (cfg : Config) => string;
}

export enum TempUnits {
    Fahrenheit = 1,
    Celsius = 2
}

export class Temp implements Displayable {

    #fahrenheit : number;

    constructor(fahrenheit : number) {
        this.#fahrenheit = fahrenheit;
    }

    get(units : TempUnits) : number {
        switch(units) {
            case TempUnits.Fahrenheit:
                return this.#fahrenheit;
            case TempUnits.Celsius:
                return (this.#fahrenheit - 32.0) / 1.8;
            default:
                throw new UnitError("Temperature unit invalid.");
        }
    }

    display(cfg : Config) : string {
        return displayTemp(this, cfg);
    }
}

export enum SpeedUnits {
    Mph = 1,
    Mps = 2,
    Kph = 3,
    Kn = 4,
    Fps = 5,
    Beaufort = 6
}

export class Speed implements Displayable {

    #mph : number;

    constructor(mph : number) {
        this.#mph = mph;
    }

    get(units : SpeedUnits) : number {
        switch(units) {
            case SpeedUnits.Mph:
                return this.#mph;
            case SpeedUnits.Mps:
                return this.#mph * 0.44704;
            case SpeedUnits.Kph:
                return this.#mph * 1.609344;
            case SpeedUnits.Kn:
                return this.#mph * 0.868976;
            case SpeedUnits.Fps:
                return this.#mph * 1.466667;
            case SpeedUnits.Beaufort:
                // The upper end of the scale of each Beaufort number
                // Numbers obtained from Wikipedia
                const maxes = [ 1, 3, 7, 12, 18, 24, 31, 38, 46, 54, 63, 72 ];
                for(let i = 0; i < maxes.length; i++) {
                    if(this.#mph <= maxes[i]) return i;
                }
                // Anything > 72 mph is a 12
                return 12;
            default:
                throw new UnitError("Speed unit invalid.");
        }
    }

    display(cfg : Config) : string {
        return displaySpeed(this, cfg);
    }
}

export enum DirectionUnits {
    Degrees = 1,
    EightPoint = 2,
    Arrows = 3
}

export class Direction implements Displayable {

    #degrees : number;

    constructor(degrees : number) {
        let deg = degrees % 360;
        if(deg < 0) deg += 360;
        this.#degrees = deg;
    }

    get(unit : DirectionUnits) : number | string {
        switch(unit) {
            case DirectionUnits.Degrees:
                return this.#degrees;
            case DirectionUnits.EightPoint:
                const point = Math.round(this.#degrees / (360 / 8));
                // While it's not possible to be exactly 8 (second N),
                // We could round up to 8 since 7.9 and others are valid inputs
                const map = [ _g("N"), _g("NE"), _g("E"), _g("SE"), _g("S"), _g("SW"), _g("W"), _g("NW"), _g("N") ];
                return map[point];
            case DirectionUnits.Arrows: {
                // Wind direction is where the wind comes from, but the arrow
                // points where it's going, so a north wind is a down arrow
                const point = Math.round(this.#degrees / (360 / 8)) % 8;
                const arrows = [ "\u2193", "\u2199", "\u2190", "\u2196", "\u2191", "\u2197", "\u2192", "\u2198" ];
                // U+FE0E asks for the text glyph so the diagonals don't render as emoji
                return arrows[point] + "\uFE0E";
            }
            default:
                throw new UnitError("Direction unit invalid.");
        }
    }

    display(cfg : Config) : string {
        return displayDirection(this, cfg);
    }
}

export enum PressureUnits {
    InHg = 1,
    HPa = 2,
    MmHg = 3
}

export class Pressure implements Displayable {

    #inHg : number;

    constructor(inHg : number) {
        this.#inHg = inHg;
    }

    get(unit : PressureUnits) : number {
        switch(unit) {
            case PressureUnits.InHg:
                return this.#inHg;
            case PressureUnits.HPa:
                return this.#inHg * 33.86389;
            case PressureUnits.MmHg:
                return this.#inHg * 25.4;
            default:
                throw new UnitError("Pressure unit invalid.");
        }
    }

    display(cfg : Config) : string {
        return displayPressure(this, cfg);
    }
}

export enum RainMeasurementUnits {
    In = 1,
    Mm = 2,
    Cm = 3,
    Pt = 4
}

export class RainMeasurement implements Displayable {

    #inches : number;

    constructor(inches : number) {
        this.#inches = inches;
    }

    get(unit : RainMeasurementUnits) : number {
        switch(unit) {
            case RainMeasurementUnits.In:
                return this.#inches;
            case RainMeasurementUnits.Mm:
                return this.#inches * 25.4;
            case RainMeasurementUnits.Cm:
                return this.#inches * 2.54;
            case RainMeasurementUnits.Pt:
                return this.#inches * 0.01;
            default:
                throw new UnitError("Rain measurement unit invalid.");
        }
    }

    display(cfg : Config) : string {
        return displayRainMeasurement(this, cfg);
    }
}

export class RainRate implements Displayable {

    #inchesPerHour : number;

    constructor(inchesPerHour : number) {
        this.#inchesPerHour = inchesPerHour;
    }

    get(unit : RainMeasurementUnits) : number {
        switch(unit) {
            case RainMeasurementUnits.In:
                return this.#inchesPerHour;
            case RainMeasurementUnits.Mm:
                return this.#inchesPerHour * 25.4;
            case RainMeasurementUnits.Cm:
                return this.#inchesPerHour * 2.54;
            case RainMeasurementUnits.Pt:
                return this.#inchesPerHour * 0.01;
            default:
                throw new UnitError("Rain rate unit invalid.");
        }
    }

    display(cfg : Config, showUnit : boolean = true) : string {
        return displayRainRate(this, cfg, showUnit);
    }
}

export enum DistanceUnits {
    Mi = 1,
    Km = 2,
    Ft = 3,
    M = 4
}

export class Distance implements Displayable {

    #miles : number;

    constructor(miles : number) {
        this.#miles = miles;
    }

    get(unit : DistanceUnits) : number {
        switch(unit) {
            case DistanceUnits.Mi:
                return this.#miles;
            case DistanceUnits.Km:
                return this.#miles * 1.609344;
            case DistanceUnits.Ft:
                return this.#miles * 5280;
            case DistanceUnits.M:
                return this.#miles * 1609.344;
            default:
                throw new UnitError("Distance unit invalid.");
        }
    }

    display(cfg : Config) : string {
        const suffices = [ "mi", "km", "ft", "m" ];
        const unit = cfg.getDistanceUnit();
        return `${this.get(unit)} ${suffices[unit]}`;
    }
}


export class SpeedAndDir implements Displayable {

    #speed : Speed;
    #dir : Direction | null;

    constructor(speed : Speed, dir : Direction | null) {
        this.#speed = speed;
        this.#dir = dir;
    }

    display(cfg : Config) : string {
        if(!this.#dir) return displaySpeed(this.#speed, cfg);
        // "SW 8 mph" and "↓ 8 mph" read naturally, but degrees need a comma
        // so the two numbers don't run together, like "225°, 8 mph"
        const sep = cfg.getDirectionUnit() === DirectionUnits.Degrees ? ", " : " ";
        return displayDirection(this.#dir, cfg) + sep +
            displaySpeed(this.#speed, cfg);
    }

}

export class Percentage implements Displayable {
    #percentage : number;
    constructor(zeroToOneHundred : number) {
        this.#percentage = zeroToOneHundred;
    }
    get() : number {
        return this.#percentage;
    }
    display(_cfg : Config) : string {
        return `${Math.round(this.#percentage)}%`;
    }
}

export class GettextKey implements Displayable {
    #key : string;
    constructor(key : string) {
        this.#key = key;
    }
    display(_cfg : Config) : string {
        return _g(this.#key);
    }
}

export class Countdown implements Displayable {
    #date : Date;
    constructor(date : Date) {
        this.#date = date;
    }
    display(cfg : Config) : string {
        const now = new Date();
        const diff = this.#date.getTime() - now.getTime();
        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if(minutes < 1) return _g("Now");
        if(days >= 1) return _g("%d d").format(days);
        if(hours >= 1) return _g("%d h").format(hours);
        return _g("%d min").format(minutes);
    }
}

export enum AirQualityUnits {
    UsAqi = 1,
    EuropeanAqi = 2
}

export class AirQuality implements Displayable {

    #usAqi : PollutantValues;

    /**
     * @param usAqi The US AQI of each pollutant
     */
    constructor(usAqi : PollutantValues) {
        this.#usAqi = usAqi;
    }

    /**
     * @returns The air quality, or null if no pollutant has a value
     */
    static fromUsAqi(usAqi : Partial<Record<Pollutant, number | null>>) : AirQuality | null {
        const known : PollutantValues = { };
        for(const [ p, aqi ] of Object.entries(usAqi) as [ Pollutant, number | null ][]) {
            if(typeof aqi === "number" && Number.isFinite(aqi)) known[p] = aqi;
        }
        return Object.keys(known).length > 0 ? new AirQuality(known) : null;
    }

    /**
     * @param ugm3 The concentration of each pollutant in µg/m³
     * @returns The air quality, or null if no pollutant has a value
     */
    static fromConcentrations(ugm3 : Partial<Record<Pollutant, number | null>>) : AirQuality | null {
        const usAqi : Partial<Record<Pollutant, number | null>> = { };
        for(const [ p, c ] of Object.entries(ugm3) as [ Pollutant, number | null ][]) {
            usAqi[p] = typeof c === "number" ? usAqiFromConcentration(p, c) : null;
        }
        return AirQuality.fromUsAqi(usAqi);
    }

    /**
     * Gets the index, which is the worst of any pollutant's,
     * or null if none of the pollutants are part of that index.
     */
    get(units : AirQualityUnits) : number | null {
        const entries = Object.entries(this.#usAqi) as [ Pollutant, number ][];
        let indices : number[];
        switch(units) {
            case AirQualityUnits.UsAqi:
                indices = entries.map(([ _, aqi ]) => aqi);
                break;
            case AirQualityUnits.EuropeanAqi:
                indices = entries
                    .map(([ p, aqi ]) => europeanAqiFromConcentration(p, concentrationFromUsAqi(p, aqi)))
                    .filter(i => i !== null);
                break;
            default:
                throw new UnitError("Air quality unit invalid.");
        }
        return indices.length > 0 ? Math.max(...indices) : null;
    }

    display(cfg : Config) : string {
        const index = this.get(cfg.getAirQualityUnit());
        return index === null ? "\u2014" : `${Math.round(index)}`;
    }
}
