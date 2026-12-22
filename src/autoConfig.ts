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

import Gio from "gi://Gio";
import { UnitPreset, writeGTypeAS, SearchProvider } from "./config.js";
import { getMyLocation, MyLocResult } from "./myLocation.js";
import { Location } from "./location.js";
import { gettext as _g } from "./gettext.js"
import { getLocales, getCountryCode, getSystemLocaleCountryCode } from "./lang.js"
import { AutoConfigFailError } from "./errors.js"

// United States, Puerto Rico, Guam, U.S. Virgin Islands, American Samoa,
// Northern Mariana Islands, U.S. Minor Outlying Islands, Palau, Micronesia,
// Marshall Islands, Liberia, Bahamas, Belize, Cayman Islands
const US_UNITS : string[] = [
    "US", "PR", "GU", "VI", "AS", "MP", "UM", "PW", "FM", "MH", "LR", "BS", "BZ", "KY"
];
// Countries whose weather services give wind in m/s:
// Denmark, Finland, Sweden, Norway, Iceland, Faroe Islands, Greenland, Åland,
// Svalbard and Jan Mayen, Estonia, Latvia, Lithuania, Russia, Belarus, Ukraine,
// Moldova, Kazakhstan, Uzbekistan, Azerbaijan, Czechia, Slovakia, Serbia,
// Japan, South Korea
const NORDIC : string[] = [
    "DK", "FI", "SE", "NO", "IS", "FO", "GL", "AX", "SJ",
    "EE", "LV", "LT", "RU", "BY", "UA", "MD", "KZ", "UZ", "AZ",
    "CZ", "SK", "RS", "JP", "KR"
];

async function readFileAsync(path : string) : Promise<string | null> {

    const f = Gio.File.new_for_path(path);
    return new Promise<string | null>(resolve => {
        f.load_contents_async(null, (_, res) => {
            try {
                const [ ok, contents ] = f.load_contents_finish(res);
                if(!ok) {
                    resolve(null);
                    return;
                }
                const str = new TextDecoder().decode(contents);
                resolve(str);
                return;
            } catch(e) {
                resolve(null);
                return;
            }
        });
    });
}

/**
 * SMBIOS chassis types for computers that stay in one place.
 * 3 Desktop, 4 Low Profile Desktop, 5 Pizza Box, 6 Mini Tower, 7 Tower,
 * 13 All in One, 15 Space-saving, 16 Lunch Box, 24 Sealed-case PC,
 * 35 Mini PC, 36 Stick PC
 */
const DESKTOP_CHASSIS_TYPES = [ 3, 4, 5, 6, 7, 13, 15, 16, 24, 35, 36 ];

/**
 * Tests if this computer is a desktop.
 * @returns True if a desktop, otherwise false if not or unknown.
 */
async function isDesktop() : Promise<boolean> {
    const str = await readFileAsync("/sys/class/dmi/id/chassis_type");
    // Return false if file read failed
    if(!str) return false;

    return DESKTOP_CHASSIS_TYPES.includes(parseInt(str, 10));
}

function normalizeCountryCode(cc : string | null) : string | null {
    if(!cc) return null;
    cc = cc.toUpperCase();
    return cc === "UK" ? "GB" : cc;
}

/**
 * Gets the country of the Formats region in GNOME Settings.
 * @returns The country code, or null if the user never set a region
 */
function getFormatsCountryCode() : string | null {
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup("org.gnome.system.locale", true);
    if(!schema?.has_key("region")) return null;
    const region = new Gio.Settings({ settings_schema: schema }).get_string("region");
    return region ? normalizeCountryCode(getSystemLocaleCountryCode(region)) : null;
}

/**
 * Gets the country of the first system locale that has one, like en_US.
 */
function getLocaleCountryCode() : string | null {
    for(const l of getLocales() ?? [ ]) {
        const cc = getCountryCode(l);
        if(cc) return normalizeCountryCode(cc);
    }
    return null;
}

function getUnitPreset(cc : string | null) : UnitPreset {
    if(cc && US_UNITS.includes(cc)) return UnitPreset.US;
    if(cc === "GB") return UnitPreset.UK;
    if(cc && NORDIC.includes(cc)) return UnitPreset.Nordic;
    return UnitPreset.Metric;
}

/**
 * Guesses based on the specific computer what settings
 * he/she will want.
 */
export async function setFirstTimeConfig(settings : Gio.Settings) {

    let myLoc : MyLocResult | null = null;
    try {
        myLoc = await getMyLocation();
    } catch(e) {
        console.log(`SimpleWeather caught get my location error in autoconfig: ${e}`);
    }
    // Some providers succeed but don't know the country
    const ipCc = normalizeCountryCode(myLoc?.country ?? null);
    const formatsCc = getFormatsCountryCode();
    const localeCc = getLocaleCountryCode();

    // The Formats region is set on purpose so it's the best sign of which units
    // the user wants, but the IP is the best sign of where the computer is
    const unitsCc = formatsCc ?? ipCc ?? localeCc;
    const whereCc = ipCc ?? localeCc ?? formatsCc;
    if(!myLoc && !whereCc) throw new AutoConfigFailError();

    settings.set_enum("unit-preset", getUnitPreset(unitsCc));
    if(whereCc === "CN") {
        // Nominatim/OpenStreetMap are blocked by China's GFW
        // Note that Hong Kong and Taiwan are not subject to the GFW
        settings.set_enum("search-provider", SearchProvider.OpenMeteo);
    }
    // If it isn't a laptop then set your location once and never query the server again,
    // but if the location couldn't be found leave it on My Location so it tries again later
    if(myLoc && await isDesktop()) {
        const loc = Location.newCoords(myLoc.city ?? _g("Unnamed Location"), myLoc.lat, myLoc.lon);
        const strArr = [ loc.toString() ];
        settings.set_value("locations", writeGTypeAS(strArr));
    }

}
