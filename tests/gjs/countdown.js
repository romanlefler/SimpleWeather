import { setUpGettext } from "../../dist/build/gettext.js";
import { Countdown } from "../../dist/build/units.js";

setUpGettext(s => s);
// GNOME Shell adds this, but plain GJS doesn't
String.prototype.format = imports.format.format;

const MINUTE_MS = 60 * 1000;
// Each offset is padded by half a minute so the time this takes to run doesn't matter
const offsetsMin = JSON.parse(ARGV[0]);
const displayed = offsetsMin.map(min =>
    new Countdown(new Date(Date.now() + min * MINUTE_MS + MINUTE_MS / 2)).display(null));

print(JSON.stringify(displayed));
