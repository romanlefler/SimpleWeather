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
import { Countdown, Direction, Percentage, Pressure, RainMeasurement, Speed, SpeedAndDir, Temp } from "../units.js";
import { Condition, Forecast, Weather, gettextCondit } from "../weather.js";
import { getGIconName, Icons } from "../icons.js";
import { Provider } from "./provider.js";
import { Location } from "../location.js";
import { OutsideUsError, SERVICE_DOWN_CODES, ServiceStatusError } from "../errors.js";
import { isSunUp, nextSunrise, nextSunset } from "../suntimes.js";

const ENDPOINT = "https://api.weather.gov";
export const NWS_NAME = "NWS";

const HOUR_MS = 60 * 60 * 1000;
const HOUR_COUNT = 28;
const STATION_COUNT = 3;
const MAX_OBSERVATION_AGE_MS = 2 * HOUR_MS;
const MAX_STATIONS_AGE_MS = 24 * HOUR_MS;

interface NwsPoint {
    gridUrl : string;
    stationsUrl : string;
    stations? : { ids : string[], fetchedAt : number };
}

export interface NwsResponses {
    lat : number;
    lon : number;
    grid : any;
    observation : any;
}

class NwsNotFoundError extends Error {
    readonly body : any;

    constructor(url : string, body : any) {
        super(`NWS gave status code 404 for ${url}.`);
        this.name = "NwsNotFoundError";
        this.body = body;
    }
}

export class Nws implements Provider {

    readonly #soup : LibSoup;
    readonly #config : Config;
    readonly #points = new Map<string, NwsPoint>();

    readonly nameKey = NWS_NAME;

    constructor(soup : LibSoup, config : Config) {
        this.#soup = soup;
        this.#config = config;
    }

    async fetchWeather() : Promise<Weather> {
        const loc = this.#config.getMainLocation();
        const coords = await loc.latLon();
        // NWS redirects anything more precise to this
        const lat = Number(coords.lat.toFixed(4));
        const lon = Number(coords.lon.toFixed(4));
        const responses = await this.#requestWeatherJson(lat, lon);
        return this.parseWeatherJson(responses, loc);
    }

    async #requestWeatherJson(lat : number, lon : number, canRetry = true) : Promise<NwsResponses> {
        const key = `${lat},${lon}`;
        let point = this.#points.get(key);
        if(!point) {
            point = await this.#fetchPoint(lat, lon);
            this.#points.set(key, point);
        }

        try {
            const [ grid, observation ] = await Promise.all([
                this.#fetchJson(point.gridUrl),
                this.#fetchObservation(point)
            ]);
            return { lat, lon, grid, observation };
        } catch(e) {
            // NWS occasionally moves grid boundaries
            if(e instanceof NwsNotFoundError && canRetry) {
                this.#points.delete(key);
                return this.#requestWeatherJson(lat, lon, false);
            }
            throw e;
        }
    }

    async #fetchPoint(lat : number, lon : number) : Promise<NwsPoint> {
        let body;
        try {
            body = await this.#fetchJson(`${ENDPOINT}/points/${lat},${lon}`);
        } catch(e) {
            if(e instanceof NwsNotFoundError && e.body?.type?.endsWith("/InvalidPoint")) {
                throw new OutsideUsError(NWS_NAME);
            }
            throw e;
        }
        return {
            gridUrl: body.properties.forecastGridData,
            stationsUrl: body.properties.observationStations
        };
    }

    async #fetchObservation(point : NwsPoint) : Promise<any> {
        // Without an observation the forecast is used instead, so don't fail over it
        try {
            if(!point.stations || Date.now() - point.stations.fetchedAt > MAX_STATIONS_AGE_MS) {
                const body = await this.#fetchJson(point.stationsUrl, { limit: String(STATION_COUNT) });
                point.stations = {
                    ids: body.features.map((f : any) => f.properties.stationIdentifier),
                    fetchedAt: Date.now()
                };
            }

            for(const id of point.stations.ids) {
                const body = await this.#fetchJson(`${ENDPOINT}/stations/${id}/observations/latest`)
                    .catch(e => {
                        if(e instanceof NwsNotFoundError) return null;
                        throw e;
                    });
                const obs = body?.properties;
                if(!obs || obs.temperature?.value == null) continue;
                if(Date.now() - new Date(obs.timestamp).getTime() > MAX_OBSERVATION_AGE_MS) continue;
                return obs;
            }
        } catch(e) {
            console.warn("Couldn't get an NWS observation:", e);
        }
        return null;
    }

    async #fetchJson(url : string, params : Record<string, string> = { }) : Promise<any> {
        const response = await this.#soup.fetchJson(url, params, true);
        if(response.is2xx) return response.body;
        if(SERVICE_DOWN_CODES.includes(response.status)) throw new ServiceStatusError(response.status);
        if(response.status === 404) throw new NwsNotFoundError(url, response.body);
        throw new Error(
            `NWS gave status code ${response.status}. ` +
            `Reason: ${response.body?.detail ?? response.body?.title ?? "None Given"}`
        );
    }

    parseWeatherJson(responses : NwsResponses, loc : Location, now : Date = new Date()) : Weather {
        const { lat, lon, observation: obs } = responses;
        const grid = responses.grid.properties;

        const temps = hourlyValues(grid.temperature, toFahrenheit);
        const feels = hourlyValues(grid.apparentTemperature, toFahrenheit);
        const winds = hourlyValues(grid.windSpeed, toMph);
        const gustSeries = hourlyValues(grid.windGust, toMph);
        const windDirs = hourlyValues<number>(grid.windDirection, asIs);
        const humidities = hourlyValues<number>(grid.relativeHumidity, asIs);
        const pressures = hourlyValues(grid.pressure, toInHg);
        const skies = hourlyValues<number>(grid.skyCover, asIs);
        const pops = hourlyValues<number>(grid.probabilityOfPrecipitation, asIs);
        const weathers = hourlyValues<any[]>(grid.weather, asIs);

        const hour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
        const atHour = <T>(series : Map<number, T>) => series.get(hour) ?? null;

        const fromObs = (field : string, convert : (v : number, unit : string) => number | null) =>
            obs ? measure(obs[field], convert) : null;

        const obsTemp = fromObs("temperature", toFahrenheit);
        const tempF = obsTemp ?? atHour(temps);
        if(tempF === null) throw new Error("NWS has no current temperature.");

        const feelsLikeF = obsTemp !== null
            ? fromObs("heatIndex", toFahrenheit) ?? fromObs("windChill", toFahrenheit) ?? obsTemp
            : atHour(feels) ?? tempF;
        const obsWindMph = fromObs("windSpeed", toMph);
        const windMph = obsWindMph ?? atHour(winds);
        // Same source as the speed so they describe the same moment
        const windDeg = obsWindMph !== null ? fromObs("windDirection", asIs) : atHour(windDirs);
        const gustsMph = obsWindMph !== null ? fromObs("windGust", toMph) : atHour(gustSeries);
        const humidityPct = fromObs("relativeHumidity", asIs) ?? atHour(humidities);
        const pressureInHg = fromObs("seaLevelPressure", toInHg) ??
            fromObs("barometricPressure", toInHg) ?? atHour(pressures);
        const precipIn = fromObs("precipitationLastHour", toInches);
        const skyPct = (obs ? observedCloudCover(obs) : null) ?? atHour(skies);

        const temp = new Temp(tempF);
        const wind = windMph === null ? null : new Speed(windMph);
        const windDir = windDeg === null ? null : new Direction(windDeg);
        const observedAt = obs ? new Date(obs.timestamp) : new Date(hour);
        const isNight = isSunUp(lat, lon, now) === false;
        const { c: condit, i: icon } = (obs && observedCondition(obs)) ??
            forecastCondition(atHour(weathers), skyPct);

        // NWS only covers latitudes that always have a sunrise and sunset within a year
        const sunrise = nextSunrise(lat, lon, now)!;
        const sunset = nextSunset(lat, lon, now)!;

        const hourForecast : Forecast[] = [ ];
        for(let i = 0; i < HOUR_COUNT; i++) {
            const t = hour + i * HOUR_MS;
            const fTemp = temps.get(t);
            if(fTemp === undefined) break;
            const date = new Date(t);
            const fIsNight = isSunUp(lat, lon, date) === false;
            const fIcon = forecastCondition(weathers.get(t) ?? null, skies.get(t) ?? null);
            hourForecast.push({
                date,
                gIconName: getGIconName(fIcon.i, fIsNight),
                conditionText: gettextCondit(fIcon.c, fIsNight),
                temp: new Temp(fTemp),
                precipChancePercent: pops.get(t) ?? 0
            });
        }

        const dayForecast = dailyForecast(now, {
            temps,
            pops,
            weathers,
            skies,
            mins: dailyValues(grid.minTemperature, toFahrenheit),
            maxes: dailyValues(grid.maxTemperature, toFahrenheit)
        });

        return {
            condit,
            temp,
            gIconName: getGIconName(icon, isNight),
            isNight,
            observedAt,
            sunrise,
            sunset,
            forecast: dayForecast,
            hourForecast,
            feelsLike: new Temp(feelsLikeF),
            wind,
            gusts: gustsMph === null ? null : new Speed(gustsMph),
            windDir,
            humidity: humidityPct === null ? null : new Percentage(humidityPct),
            pressure: pressureInHg === null ? null : new Pressure(pressureInHg),
            uvIndex: null,
            precipitation: precipIn === null ? null : new RainMeasurement(precipIn),
            cloudCover: skyPct === null ? null : new Percentage(skyPct),
            conditionText: gettextCondit(condit, isNight),
            windSpeedAndDir: wind === null ? null : new SpeedAndDir(wind, windDir),
            providerName: this.nameKey,
            loc,
            sunEventCountdown: new Countdown(sunrise < sunset ? sunrise : sunset)
        };
    }

}

interface DayTotals {
    date : Date;
    hours : number;
    min : number;
    max : number;
    pop : number;
    cond : Cond;
}

interface DailySeries {
    temps : Map<number, number>;
    pops : Map<number, number>;
    weathers : Map<number, any[]>;
    skies : Map<number, number>;
    mins : Map<number, number>;
    maxes : Map<number, number>;
}

function dailyForecast(now : Date, { temps, pops, weathers, skies, mins, maxes } : DailySeries) : Forecast[] {
    const today = localDay(now.getTime()).getTime();
    const days = new Map<number, DayTotals>();
    for(const [ t, temp ] of [ ...temps ].sort((a, b) => a[0] - b[0])) {
        if(t < today) continue;
        const date = localDay(t);
        const cond = forecastCondition(weathers.get(t) ?? null, skies.get(t) ?? null);
        const pop = pops.get(t) ?? 0;

        const day = days.get(date.getTime());
        if(!day) {
            days.set(date.getTime(), { date, hours: 1, min: temp, max: temp, pop, cond });
            continue;
        }
        day.hours++;
        day.min = Math.min(day.min, temp);
        day.max = Math.max(day.max, temp);
        day.pop = Math.max(day.pop, pop);
        if(cond.s > day.cond.s) day.cond = cond;
    }

    // Today has already started, but a later day missing hours is where the forecast ends.
    // 23 allows for daylight saving time.
    return [ ...days.values() ]
        .filter((day, i) => i === 0 || day.hours >= 23)
        .map(day => ({
            date: day.date,
            gIconName: getGIconName(day.cond.i, false),
            conditionText: gettextCondit(day.cond.c, false),
            tempMin: new Temp(mins.get(day.date.getTime()) ?? day.min),
            tempMax: new Temp(maxes.get(day.date.getTime()) ?? day.max),
            precipChancePercent: day.pop
        }));
}

interface LayerValue<T> {
    startMs : number;
    hours : number;
    value : T;
}

function layerValues<T>(layer : any, convert : (v : any, unit : string) => T | null) : LayerValue<T>[] {
    const values : LayerValue<T>[] = [ ];
    for(const { validTime, value } of layer?.values ?? [ ]) {
        if(value === null) continue;
        const converted = convert(value, layer.uom);
        // Every value in a layer has the same unit
        if(converted === null) {
            console.warn(`NWS layer has an unknown unit: ${layer.uom}`);
            return [ ];
        }
        const [ start, duration ] = validTime.split("/");
        values.push({ startMs: new Date(start).getTime(), hours: durationHours(duration), value: converted });
    }
    return values;
}

/**
 * Expands a gridpoint layer, whose values each cover an ISO 8601 interval, into a value per hour.
 */
function hourlyValues<T>(layer : any, convert : (v : any, unit : string) => T | null) : Map<number, T> {
    const map = new Map<number, T>();
    for(const { startMs, hours, value } of layerValues(layer, convert)) {
        for(let h = 0; h < hours; h++) map.set(startMs + h * HOUR_MS, value);
    }
    return map;
}

// Keyed by the local day of each interval's midpoint, so an overnight low goes on the morning it ends
function dailyValues(layer : any, convert : (v : any, unit : string) => number | null) : Map<number, number> {
    const map = new Map<number, number>();
    for(const { startMs, hours, value } of layerValues(layer, convert)) {
        map.set(localDay(startMs + hours * HOUR_MS / 2).getTime(), value);
    }
    return map;
}

function localDay(ms : number) : Date {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function durationHours(duration : string) : number {
    const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?$/.exec(duration);
    if(!match) {
        console.warn(`NWS gave an unknown duration: ${duration}`);
        return 0;
    }
    return Number(match[1] ?? 0) * 24 + Number(match[2] ?? 0);
}

function measure(field : any, convert : (v : number, unit : string) => number | null) : number | null {
    if(field?.value === null || field?.value === undefined) return null;
    const converted = convert(field.value, field.unitCode);
    if(converted === null) console.warn(`NWS observation has an unknown unit: ${field.unitCode}`);
    return converted;
}

function asIs<T>(v : T) : T {
    return v;
}

function toFahrenheit(v : number, unit : string) : number | null {
    if(unit === "wmoUnit:degC") return v * 9 / 5 + 32;
    if(unit === "wmoUnit:degF") return v;
    return null;
}

function toMph(v : number, unit : string) : number | null {
    if(unit === "wmoUnit:km_h-1") return v / 1.609344;
    if(unit === "wmoUnit:m_s-1") return v * 2.236936;
    return null;
}

function toInHg(v : number, unit : string) : number | null {
    if(unit === "wmoUnit:Pa") return v / 3386.389;
    if(unit === "wmoUnit:hPa") return v / 33.86389;
    return null;
}

function toInches(v : number, unit : string) : number | null {
    if(unit === "wmoUnit:mm") return v / 25.4;
    return null;
}

/**
 * A condition and icon, where a higher `s` is more severe and wins when several apply.
 */
interface Cond {
    c : Condition;
    i : string;
    s : number;
}

const CLEAR : Cond = { c: Condition.CLEAR, i: Icons.Clear, s: 0 };
const PARTLY_CLOUDY : Cond = { c: Condition.CLOUDY, i: Icons.Cloudy, s: 1 };
const OVERCAST : Cond = { c: Condition.CLOUDY, i: Icons.Overcast, s: 2 };
const FOG : Cond = { c: Condition.CLOUDY, i: Icons.Foggy, s: 3 };
const WINDY : Cond = { c: Condition.WINDY, i: Icons.Windy, s: 4 };
const LIGHT_RAIN : Cond = { c: Condition.RAINY, i: Icons.RainScattered, s: 5 };
const RAIN : Cond = { c: Condition.RAINY, i: Icons.Rainy, s: 6 };
const SNOW : Cond = { c: Condition.SNOWY, i: Icons.Snowy, s: 7 };
const FREEZING_RAIN : Cond = { c: Condition.RAINY, i: Icons.FreezingRain, s: 8 };
const HAIL : Cond = { c: Condition.SNOWY, i: Icons.Hail, s: 9 };
const STORM : Cond = { c: Condition.STORMY, i: Icons.Stormy, s: 10 };
const TORNADO : Cond = { c: Condition.STORMY, i: Icons.Tornado, s: 11 };

// Below a "chance", like NWS's own forecast icons
const IGNORED_COVERAGES = new Set([ "slight_chance", "isolated" ]);

function forecastCondition(weathers : any[] | null, skyPct : number | null) : Cond {
    let best = skyCondition(skyPct);
    for(const w of weathers ?? [ ]) {
        if(!w.weather || IGNORED_COVERAGES.has(w.coverage)) continue;
        const cond = forecastWeatherCondition(w.weather, w.intensity);
        if(cond && cond.s > best.s) best = cond;
    }
    return best;
}

function skyCondition(skyPct : number | null) : Cond {
    if(skyPct === null || skyPct < 38) return CLEAR;
    if(skyPct < 88) return PARTLY_CLOUDY;
    return OVERCAST;
}

function forecastWeatherCondition(type : string, intensity : string | null) : Cond | null {
    switch(type) {
        case "thunderstorms":
            return STORM;
        case "hail":
            return HAIL;
        case "freezing_rain":
        case "freezing_drizzle":
        case "sleet":
            return FREEZING_RAIN;
        case "snow":
        case "snow_showers":
        case "blowing_snow":
        case "ice_crystals":
            return SNOW;
        case "rain":
        case "rain_showers":
            return intensity === "light" || intensity === "very_light" ? LIGHT_RAIN : RAIN;
        case "drizzle":
            return LIGHT_RAIN;
        case "fog":
        case "freezing_fog":
        case "ice_fog":
        case "haze":
        case "smoke":
        case "blowing_dust":
        case "blowing_sand":
        case "volcanic_ash":
            return FOG;
        default:
            return null;
    }
}

/**
 * The condition a station reports, or null if it reports neither weather nor clouds.
 */
function observedCondition(obs : any) : Cond | null {
    const cloudPct = observedCloudCover(obs);
    let best = cloudPct === null ? null : skyCondition(cloudPct);
    for(const w of obs.presentWeather ?? [ ]) {
        if(w.inVicinity) continue;
        const cond = observedWeatherCondition(w);
        if(cond && (!best || cond.s > best.s)) best = cond;
    }
    return best;
}

// The middle of each amount's range of oktas
const CLOUD_AMOUNT_PCT = new Map([
    [ "CLR", 0 ], [ "SKC", 0 ], [ "FEW", 19 ], [ "SCT", 44 ], [ "BKN", 75 ], [ "OVC", 100 ], [ "VV", 100 ]
]);

function observedCloudCover(obs : any) : number | null {
    let max : number | null = null;
    for(const layer of obs.cloudLayers ?? [ ]) {
        const pct = CLOUD_AMOUNT_PCT.get(layer.amount);
        if(pct !== undefined && (max === null || pct > max)) max = pct;
    }
    return max;
}

function observedWeatherCondition(w : any) : Cond | null {
    const freezing = w.modifier === "freezing";
    switch(w.weather) {
        case "funnel_cloud":
            return TORNADO;
        case "thunderstorms":
            return STORM;
        case "hail":
        case "snow_pellets":
            return HAIL;
        case "ice_pellets":
            return FREEZING_RAIN;
        case "snow":
        case "snow_grains":
        case "ice_crystals":
            return SNOW;
        case "rain":
            if(freezing) return FREEZING_RAIN;
            return w.intensity === "light" ? LIGHT_RAIN : RAIN;
        case "drizzle":
            return freezing ? FREEZING_RAIN : LIGHT_RAIN;
        case "squalls":
            return WINDY;
        case "fog_mist":
        case "fog":
        case "haze":
        case "smoke":
        case "dust":
        case "sand":
        case "spray":
        case "volcanic_ash":
        case "dust_storm":
        case "sand_storm":
        case "dust_whirls":
            return FOG;
        default:
            return null;
    }
}
