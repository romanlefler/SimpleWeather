import Gio from "gi://Gio";

import { setUpGettext } from "../../dist/build/gettext.js";
import { AirQuality, AirQualityUnits } from "../../dist/build/units.js";
import { OpenMeteo } from "../../dist/build/providers/openmeteo.js";
import { parseAirPollution } from "../../dist/build/providers/openweathermap.js";
import { QWeather } from "../../dist/build/providers/qweather.js";

setUpGettext(s => s);

const [ source, arg ] = ARGV;

let airQuality;
if(source === "ugm3") {
    airQuality = AirQuality.fromConcentrations(JSON.parse(arg));
} else {
    const [ success, contents ] = Gio.File.new_for_path(arg).load_contents(null);
    if(!success) throw new Error(`Could not load fixture: ${arg}`);
    const json = JSON.parse(new TextDecoder().decode(contents));

    switch(source) {
        case "openmeteo":
            airQuality = new OpenMeteo(null, null).parseAirQualityJson(json);
            break;
        case "openweathermap":
            airQuality = parseAirPollution(json);
            break;
        case "qweather":
            airQuality = new QWeather(null, null).parseAirQualityJson(json);
            break;
        default:
            throw new Error(`Unknown source: ${source}`);
    }
}

function round(n) {
    return n === null ? null : Math.round(n * 100) / 100;
}

function display(units) {
    return airQuality.display({ getAirQualityUnit: () => units });
}

print(JSON.stringify(airQuality === null ? null : {
    usAqi: round(airQuality.get(AirQualityUnits.UsAqi)),
    europeanAqi: round(airQuality.get(AirQualityUnits.EuropeanAqi)),
    usDisplay: display(AirQualityUnits.UsAqi),
    europeanDisplay: display(AirQualityUnits.EuropeanAqi)
}));
