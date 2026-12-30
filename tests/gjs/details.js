import { setUpGettext } from "../../dist/build/gettext.js";
import { displayDetail } from "../../dist/build/details.js";

setUpGettext(s => s);

const weather = JSON.parse(ARGV[0]);
const displayed = JSON.parse(ARGV[1]).map(([ detail, onlyValue ]) =>
    displayDetail(weather, detail, s => s, null, onlyValue));

print(JSON.stringify(displayed));
