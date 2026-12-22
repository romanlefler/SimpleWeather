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

// @ts-ignore - no typescript declarations for Geoclue
import Geoclue from "gi://Geoclue";
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { LatLon } from "./location.js";
import { NoLocServiceError } from "./errors.js";
import { LibSoup } from "./libsoup.js";
import { Config } from "./config.js";

let soup : LibSoup;
let config : Config;

let cachedMyLoc : MyLocResult | null = null;
let isGettingLoc : Promise<MyLocResult> | null = null;
let lastGotTime : Date = new Date(0);

/**
 * Geoclue only answers once it has a position, so without a working
 * location source it would never answer and the weather would never load.
 */
const GEOCLUE_TIMEOUT_SEC = 30;
let geoclueCancellable : Gio.Cancellable | null = null;
let geoclueTimeoutId : number | null = null;

export enum MyLocationProvider {
    IpInfoIo = 1,
    Geoclue = 2,
    Disable = 3,
    Ipapi = 4,
    IpSb = 5
}

export interface MyLocResult extends LatLon {
    city : string | null;
    country : string | null;
}

function cloneCache() : MyLocResult {
    return {
        lat: cachedMyLoc!.lat,
        lon: cachedMyLoc!.lon,
        city: cachedMyLoc!.city,
        country: cachedMyLoc!.country
    };
}

export function setUpMyLocation(inSoup : LibSoup, inConfig : Config) : void {
    soup = inSoup;
    config = inConfig;
}

export function freeMyLocation() {
    if(geoclueTimeoutId !== null) GLib.source_remove(geoclueTimeoutId);
    geoclueTimeoutId = null;
    geoclueCancellable?.cancel();
    geoclueCancellable = null;
    // @ts-ignore
    soup = undefined;
    // @ts-ignore
    config = undefined;
}
    
export async function getMyLocation() : Promise<MyLocResult> {
    // Checked before the cache so a location found before disabling isn't used
    const provider = config.getMyLocationProvider();
    if(provider === MyLocationProvider.Disable) throw new Error("My Location Disabled");

    if (cachedMyLoc) {
        const diffMin = (Date.now() - lastGotTime.getTime()) / 1000 / 60;

        const refreshIntervalMin = config.getMyLocationRefreshMin();
        if (diffMin < refreshIntervalMin) return cloneCache();
    }

    try {
        // This allows us to not wait for two or more different
        // async requests
        if(!isGettingLoc) {
            switch(provider) {
                case MyLocationProvider.IpInfoIo:
                    isGettingLoc = ipinfoGetLoc();
                    break;
                case MyLocationProvider.Geoclue:
                    isGettingLoc = geoclueGetLoc();
                    break;
                case MyLocationProvider.Ipapi:
                    isGettingLoc = ipapiGetLoc();
                    break;
                case MyLocationProvider.IpSb:
                    isGettingLoc = ipsbGetLoc();
                    break;
            }
        }

        const loc = await isGettingLoc;
        // Error responses like rate limits can parse into a location with no coordinates
        if(!Number.isFinite(loc?.lat) || !Number.isFinite(loc?.lon)) {
            throw new Error("My Location response had no coordinates.");
        }
        cachedMyLoc = loc;
    }
    catch (e) {
        // With no old location to fall back on, the caller needs the real error
        // to tell no internet apart from other failures and to show its message
        if(!cachedMyLoc) throw e;
        console.error(e);
    }
    finally {
        isGettingLoc = null;
        lastGotTime = new Date();
    }
    return cloneCache();
}

async function ipinfoGetLoc() : Promise<MyLocResult> {
    const params = {
        token: "c9ff6ef8fa57bd" // don't look
    };
    const resp = await soup.fetchJson("https://ipinfo.io/json", params);
    if(!resp.is2xx) throw new Error(`ipinfo.io responded with error ${resp.status}.`);

    const body = resp.body;
    const coords = body.loc.split(",");
    return {
        lat: parseFloat(coords[0]),
        lon: parseFloat(coords[1]),
        city: body.city ?? null,
        country: body.country ?? null
    };
}

async function ipapiGetLoc() : Promise<MyLocResult> {
    const resp = await soup.fetchJson("https://ipapi.co/json", { });
    if(!resp.is2xx) throw new Error(`ipapi.co responded with error ${resp.status}.`);

    const body = resp.body;
    return {
        lat: body.latitude,
        lon: body.longitude,
        city: body.city ?? null,
        country: body.country_code ?? null
    };
}

async function ipsbGetLoc() : Promise<MyLocResult> {
    // ip.sb requires an application-specific UA: https://ip.sb/api/
    const resp = await soup.fetchJson("https://api.ip.sb/geoip", { }, true);
    if(!resp.is2xx) throw new Error(`ip.sb responded with error ${resp.status}.`);

    const body = resp.body;
    return {
        lat: body.latitude,
        lon: body.longitude,
        city: body.city ?? null,
        country: body.country_code ?? null
    };
}

// Geoclue will no longer work for most users since Mozilla
// has disconitnued their geolocation service
async function geoclueGetLoc() : Promise <MyLocResult> {
    return new Promise<MyLocResult>((resolve, reject) => {
        const cancellable = new Gio.Cancellable();
        geoclueCancellable = cancellable;
        const cleanUp = () => {
            if(geoclueCancellable !== cancellable) return;
            if(geoclueTimeoutId !== null) GLib.source_remove(geoclueTimeoutId);
            geoclueTimeoutId = null;
            geoclueCancellable = null;
        };

        geoclueTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, GEOCLUE_TIMEOUT_SEC, () => {
            geoclueTimeoutId = null;
            cleanUp();
            // Reject before cancelling because cancelling makes Geoclue call back with
            // a cancelled error, possibly right away, and only the first reject counts
            const msg = `Geoclue found no location within ${GEOCLUE_TIMEOUT_SEC} seconds`;
            // Geoclue waits for the network instead of failing, so while offline
            // this is reported as no internet to get retried once it's back
            if(Gio.NetworkMonitor.get_default().network_available) {
                reject(new NoLocServiceError(`${msg}.`));
            } else {
                reject(new Gio.IOErrorEnum({
                    code: Gio.IOErrorEnum.NETWORK_UNREACHABLE,
                    message: `${msg} while offline.`
                }));
            }
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });

        Geoclue.Simple.new(
            "simpleweather",
            Geoclue.AccuracyLevel.NEIGHBORHOOD,
            cancellable,
            (_ : any, result : any) => {
                cleanUp();
                let loc;
                try {
                    let simple = Geoclue.Simple.new_finish(result);
                    loc = simple.get_location();
                }
                catch (e : any) {
                    if (e.message &&
                        e.message.includes("org.freedesktop.DBus.Error.AccessDenied")) {
                        reject(new NoLocServiceError());
                        return;
                    }
                    reject(e);
                    return;
                }

                let ret : MyLocResult = {
                    lat: loc.latitude,
                    lon: loc.longitude,
                    city: null,
                    country: null
                };
                resolve(ret);
            }
        );
    });
}
