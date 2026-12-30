import Gio from "gi://Gio";

import { clearIconThemeCache, getPanelIconSource, getWeatherGIcon } from "../../dist/build/icons.js";

// Each case is [ icon name, options, panel? ] and prints what icon it resolved to.
// If panel is given as [ source, panel theme, pop-up source ] it is
// resolved like the panel icon and merged into the options.
const [ casesJson ] = ARGV;
const cases = JSON.parse(casesJson);

const results = cases.map(([ name, opts, panel ]) => {
    clearIconThemeCache();
    const fullOpts = panel ? { ...opts, ...getPanelIconSource(...panel) } : opts;
    const icon = getWeatherGIcon(name, "/extension", fullOpts);
    if(icon instanceof Gio.FileIcon) return { file: icon.get_file().get_path() };
    if(icon instanceof Gio.ThemedIcon) return { themed: icon.get_names() };
    return { unknown: String(icon) };
});

print(JSON.stringify(results));
