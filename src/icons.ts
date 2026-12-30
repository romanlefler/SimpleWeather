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
import type St from "gi://St";
import { IconThemeResolver } from "./iconTheme.js";

export const THEME_DEFAULT_ICON_SIZE = -1;

const PACKAGED_PANEL_ICON_SIZE = 24;
// Size used to pick a file from the chosen icon theme when none is given
const DEFAULT_ICON_LOOKUP_SIZE = 16;

/** Where the panel icon comes from, matching the panel-icon-source key */
export enum PanelIconSource {
    Match = 0,
    Packaged = 1,
    System = 2,
    Theme = 3
}

export const Icons = {
    Clear: "clear",
    Cloudy: "few-clouds",
    Foggy: "fog",
    FreezingRain: "freezing-rain",
    FreezingStorm: "freezing-storm",
    Hail: "snow",
    Overcast: "overcast",
    Misty: "fog",
    Rainy: "showers",
    RainScattered: "showers-scattered",
    Snowy: "snow",
    Stormy: "storm",
    Windy: "windy",
    Tornado: "tornado"
};

const THEMED_ICON_FALLBACKS : Record<string, string[]> = {
    "weather-freezing-rain": [ "weather-showers" ],
    "weather-freezing-storm": [ "weather-storm" ],
    "weather-tornado": [ "weather-severe-alert" ],
    "weather-windy": [ "weather-few-clouds" ]
};

interface WeatherIconOptions {
    symbolic? : boolean;
    packaged? : boolean;
    /** Icon theme to look in first, or empty for the default theme */
    iconTheme? : string;
    /** Logical pixel size used to pick a file from the icon theme */
    size? : number;
    /** Display scale used to pick a file from the icon theme */
    scale? : number;
}

/** Where weather icons are looked up */
export interface IconSource {
    packaged : boolean;
    /** Icon theme name, or empty for the default theme */
    iconTheme : string;
}

/**
 * Gets where the panel icon is looked up.
 * @param source Panel icon source setting
 * @param panelIconTheme Panel icon theme, only used for PanelIconSource.Theme
 * @param popup Where the pop-up icons are looked up
 */
export function getPanelIconSource(
    source : PanelIconSource,
    panelIconTheme : string,
    popup : IconSource
) : IconSource {
    switch(source) {
        case PanelIconSource.Packaged:
            return { packaged: true, iconTheme: "" };
        case PanelIconSource.System:
            return { packaged: false, iconTheme: "" };
        case PanelIconSource.Theme:
            // A blank theme name looks up the default theme
            return { packaged: false, iconTheme: panelIconTheme };
        default:
            return popup;
    }
}

let resolver : IconThemeResolver | null = null;

function getResolver(themeName : string) : IconThemeResolver | null {
    if(!themeName) return null;
    if(resolver?.themeName !== themeName) resolver = new IconThemeResolver(themeName);
    return resolver;
}

/** Forgets cached icon theme lookups, e.g. when themes are installed or removed. */
export function clearIconThemeCache() : void {
    resolver = null;
}

function iconThemeIcon(
    themeName : string,
    names : string[],
    symbolic : boolean,
    size : number,
    scale : number
) : Gio.Icon | null {
    const themeResolver = getResolver(themeName);
    if(!themeResolver) return null;

    // Prefer the day icon from the chosen theme over
    // mixing in the night icon from another theme
    const dayNames = names.filter(n => n.endsWith("-night")).map(n => n.slice(0, -"-night".length));
    const allNames = [ ...names, ...dayNames ];
    // Many themes only ship symbolic weather icons, which is
    // better than not using the chosen theme at all
    const candidates = symbolic
        ? allNames.map(n => `${n}-symbolic`)
        : [ ...allNames, ...allNames.map(n => `${n}-symbolic`) ];
    for(const name of candidates) {
        const path = themeResolver.lookup(name, size, scale);
        if(path) return new Gio.FileIcon({ file: Gio.File.new_for_path(path) });
    }
    return null;
}

function iconHasNightVariant(name: string) {
    return name === "clear" || name === "few-clouds";
}

export function getGIconName(name: string, isNight: boolean): string {
    let fullName = "weather-" + name;

    if (isNight && iconHasNightVariant(name)) fullName += "-night";
    return fullName;
}

function packagedIcon(extensionPath: string, name: string) : Gio.Icon {
    const iconPath = `${extensionPath}/icons/${name}-symbolic.svg`;
    const iconFile = Gio.File.new_for_path(iconPath);
    return new Gio.FileIcon({ file: iconFile });
}

export function getWeatherGIcon(
    name: string,
    extensionPath: string,
    opts: WeatherIconOptions = {}
) : Gio.Icon {
    const { symbolic = false, packaged = false, iconTheme = "", size = 0, scale = 1 } = opts;

    if (packaged) return packagedIcon(extensionPath, name);

    const names = [ name, ...(THEMED_ICON_FALLBACKS[name] ?? []) ];
    const lookupSize = size > 0 ? size : DEFAULT_ICON_LOOKUP_SIZE;
    const themeIcon = iconThemeIcon(iconTheme, names, symbolic, lookupSize, scale);
    if(themeIcon) return themeIcon;

    const themedNames = symbolic
        ? names.map(iconName => `${iconName}-symbolic`)
        : names;

    return Gio.ThemedIcon.new_from_names(themedNames);
}

export function updatePanelWeatherIcon(
    icon : St.Icon,
    name : string,
    extensionPath : string,
    opts : WeatherIconOptions = {}
) : void {
    icon.gicon = getWeatherGIcon(name, extensionPath, opts);
    icon.icon_size = opts.packaged ? PACKAGED_PANEL_ICON_SIZE : THEME_DEFAULT_ICON_SIZE;
}
