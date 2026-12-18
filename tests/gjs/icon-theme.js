import Gio from "gi://Gio";

import { clearIconThemeCache, getWeatherGIcon } from "../../dist/build/icons.js";

// Each case is [ icon name, options ] and prints what icon it resolved to.
const [ casesJson ] = ARGV;
const cases = JSON.parse(casesJson);

const results = cases.map(([ name, opts ]) => {
    clearIconThemeCache();
    const icon = getWeatherGIcon(name, "/extension", opts);
    if(icon instanceof Gio.FileIcon) return { file: icon.get_file().get_path() };
    if(icon instanceof Gio.ThemedIcon) return { themed: icon.get_names() };
    return { unknown: String(icon) };
});

print(JSON.stringify(results));
