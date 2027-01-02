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
import { LocationTimeoutError, NoLocServiceError } from "./errors.js";
import { MyLocationStatus } from "./myLocationStatus.js";
import { isNoInternet } from "./utils.js";
import { LibSoup } from "./libsoup.js";
import { Config } from "./config.js";

let soup : LibSoup;
let config : Config;

let cachedMyLoc : MyLocResult | null = null;
/** The provider that found the cached location. */
let cachedProvider : MyLocationProvider | null = null;
let isGettingLoc : Promise<MyLocResult> | null = null;
let gettingProvider : MyLocationProvider | null = null;
let lastGotTime : Date = new Date(0);

/**
 * Geoclue only answers once it has a position, so without a working
 * location source it would never answer and the weather would never load.
 */
const GEOCLUE_TIMEOUT_SEC = 30;
/** Timeout source IDs of Geoclue requests still waiting for an answer. */
const geoclueRequests = new Map<Gio.Cancellable, number>();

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
    // Changing providers back and forth can leave more than one waiting.
    // Cleared before cancelling since a request's callback can run during cancel().
    const waiting = [ ...geoclueRequests ];
    geoclueRequests.clear();
    for(const [cancellable, timeoutId] of waiting) {
        GLib.source_remove(timeoutId);
        cancellable.cancel();
    }
    cachedMyLoc = null;
    cachedProvider = null;
    isGettingLoc = null;
    gettingProvider = null;
    lastGotTime = new Date(0);
    // @ts-ignore
    soup = undefined;
    // @ts-ignore
    config = undefined;
}
    
/**
 * Looks up My Location now, skipping the cache, so the result is stored in
 * the my-loc-status setting for Preferences to show.
 */
export function checkMyLocation() : void {
    const provider = config.getMyLocationProvider();
    if(provider === MyLocationProvider.Disable) return;
    config.setMyLocationStatus(provider, MyLocationStatus.Checking);
    getMyLocation(true).catch(() => {
        // The result is in the status
    });
}

function isCancelled(e : unknown) : boolean {
    return e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
}

/**
 * @returns The status for a lookup that threw this, or null if it shouldn't be recorded.
 */
function statusOfError(e : unknown) : MyLocationStatus | null {
    // Cancelled requests are from disabling, which isn't a failure
    if(isCancelled(e)) return null;
    if(isNoInternet(e)) return MyLocationStatus.NoInternet;
    if(e instanceof LocationTimeoutError) return MyLocationStatus.Timeout;
    if(e instanceof NoLocServiceError) return MyLocationStatus.Unavailable;
    return MyLocationStatus.Error;
}

/**
 * @param skipCache Look up the location even if the cached one isn't due for a refresh.
 */
export async function getMyLocation(skipCache : boolean = false) : Promise<MyLocResult> {
    // Checked before the cache so a location found before disabling isn't used
    const provider = config.getMyLocationProvider();
    if(provider === MyLocationProvider.Disable) throw new Error("My Location Disabled");

    if (cachedMyLoc && cachedProvider === provider && !skipCache) {
        const diffMin = (Date.now() - lastGotTime.getTime()) / 1000 / 60;

        const refreshIntervalMin = config.getMyLocationRefreshMin();
        if (diffMin < refreshIntervalMin) return cloneCache();
    }

    // Callers share one request instead of each starting their own,
    // but not one that was started before the provider changed
    if(!isGettingLoc || gettingProvider !== provider) {
        isGettingLoc = lookUpMyLocation(provider);
        gettingProvider = provider;
    }
    const request = isGettingLoc;

    let status : MyLocationStatus | null = MyLocationStatus.Ok;
    try {
        const loc = await request;
        // Error responses like rate limits can parse into a location with no coordinates
        if(!Number.isFinite(loc?.lat) || !Number.isFinite(loc?.lon)) {
            throw new Error("My Location response had no coordinates.");
        }
        // Not cached if the extension was disabled during the request
        if(!config) return loc;
        cachedMyLoc = loc;
        cachedProvider = provider;
    }
    catch (e) {
        status = statusOfError(e);
        // With no old location to fall back on, the caller needs the real error
        // to tell no internet apart from other failures and to show its message
        if(!cachedMyLoc) throw e;
        if(!isCancelled(e)) console.error(e);
    }
    finally {
        if(isGettingLoc === request) {
            isGettingLoc = null;
            gettingProvider = null;
        }
        if(config) {
            lastGotTime = new Date();
            if(status !== null) config.setMyLocationStatus(provider, status);
        }
    }
    return cloneCache();
}

function lookUpMyLocation(provider : MyLocationProvider) : Promise<MyLocResult> {
    switch(provider) {
        case MyLocationProvider.IpInfoIo:
            return ipinfoGetLoc();
        case MyLocationProvider.Geoclue:
            return geoclueGetLoc();
        case MyLocationProvider.Ipapi:
            return ipapiGetLoc();
        case MyLocationProvider.IpSb:
            return ipsbGetLoc();
        default:
            return Promise.reject(new Error(`Unknown My Location provider ${provider}.`));
    }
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

        const timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, GEOCLUE_TIMEOUT_SEC, () => {
            geoclueRequests.delete(cancellable);
            // Reject before cancelling because cancelling makes Geoclue call back with
            // a cancelled error, possibly right away, and only the first reject counts
            const msg = `Geoclue found no location within ${GEOCLUE_TIMEOUT_SEC} seconds`;
            // Geoclue waits for the network instead of failing, so while offline
            // this is reported as no internet to get retried once it's back
            if(Gio.NetworkMonitor.get_default().network_available) {
                reject(new LocationTimeoutError(`${msg}.`));
            } else {
                reject(new Gio.IOErrorEnum({
                    code: Gio.IOErrorEnum.NETWORK_UNREACHABLE,
                    message: `${msg} while offline.`
                }));
            }
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });
        geoclueRequests.set(cancellable, timeoutId);

        Geoclue.Simple.new(
            "simpleweather",
            Geoclue.AccuracyLevel.NEIGHBORHOOD,
            cancellable,
            (_ : any, result : any) => {
                // Missing if the timeout or freeMyLocation already finished this request
                const pendingTimeoutId = geoclueRequests.get(cancellable);
                if(pendingTimeoutId !== undefined) {
                    GLib.source_remove(pendingTimeoutId);
                    geoclueRequests.delete(cancellable);
                }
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
