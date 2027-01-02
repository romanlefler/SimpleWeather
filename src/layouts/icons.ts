/*
    Copyright 2025 Roman Lefler

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
*/

import Gio from "gi://Gio";
import St from "gi://St";
import type { Extension } from "resource:///org/gnome/shell/extensions/extension.js";
import type { Config } from "../config.js";
import { clearIconThemeCache, getWeatherGIcon } from "../icons.js";

const DEFAULT_POPUP_ICON_SIZE = 64;
// St accepts 0 for default lookup behavior, but its flags enum has no zero member.
const ICON_LOOKUP_FLAGS_NONE = 0 as St.IconLookupFlags;

let iconTheme : St.IconTheme | undefined;

export function watchWeatherIconTheme(callback : () => void) : () => void {
    const theme = iconTheme ??= new St.IconTheme();
    const signalId = theme.connect("changed", () => {
        // Installed themes may have changed so old lookups can be stale
        clearIconThemeCache();
        callback();
    });
    return () => theme.disconnect(signalId);
}

export function freeWeatherIconTheme() : void {
    iconTheme = undefined;
}

export function createWeatherIcon(
    metadata : Extension["metadata"],
    name : string,
    config : Config,
    size = DEFAULT_POPUP_ICON_SIZE
) : Gio.Icon {
    const icon = getWeatherGIcon(name, metadata.path, {
        symbolic: config.getSymbolicIconsPopup(),
        packaged: config.getAlwaysPackagedIcons(),
        iconTheme: config.getIconThemeName(),
        size,
        scale: St.ThemeContext.get_for_stage(global.stage).scale_factor
    });
    // Packaged and chosen icon theme icons are already files
    if(icon instanceof Gio.FileIcon) return icon;

    iconTheme ??= new St.IconTheme();
    const filename = iconTheme.lookup_by_gicon(icon, size, ICON_LOOKUP_FLAGS_NONE)?.get_filename();
    if(!filename?.endsWith(".svg")) return icon;

    return new Gio.FileIcon({ file: Gio.File.new_for_path(filename) });
}
