import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

type Result = { file? : string, themed? : string[] };
type Opts = { symbolic? : boolean, packaged? : boolean, iconTheme? : string, size? : number, scale? : number };
type Source = { packaged : boolean, iconTheme : string };
// Matches PanelIconSource
const Panel = { Match: 0, Packaged: 1, System: 2, Theme: 3 } as const;
type PanelCase = [ typeof Panel[keyof typeof Panel], string, Source ];

// Unique names so themes installed on the machine running the tests can't interfere
const THEME = "simpleweather-test-theme";
const CHILD = "simpleweather-test-child";
const SYMBOLIC_ONLY = "simpleweather-test-symbolic";
const PIXMAPS = "simpleweather-test-pixmaps";
const CURSORS = "simpleweather-test-cursors";

let dataHome : string;

function icons() : string {
    return join(dataHome, "icons");
}

function writeTheme(name : string, index : string, files : string[]) {
    mkdirSync(join(icons(), name), { recursive: true });
    writeFileSync(join(icons(), name, "index.theme"), index);
    for(const file of files) {
        const path = join(icons(), name, file);
        mkdirSync(join(path, ".."), { recursive: true });
        writeFileSync(path, "<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
    }
}

function scalableIndex(name : string, extra = "") : string {
    return `[Icon Theme]
Name=${name}
Directories=scalable/status
${extra}
[scalable/status]
Size=48
MinSize=8
MaxSize=512
Type=Scalable
`;
}

function resolve(...cases : ([ string, Opts ] | [ string, Opts, PanelCase ])[]) : Result[] {
    const runner = fileURLToPath(new URL("./gjs/icon-theme.js", import.meta.url));
    const result = spawnSync("gjs", [ "-m", runner, JSON.stringify(cases) ], {
        encoding: "utf8",
        env: { ...process.env, XDG_DATA_HOME: dataHome }
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const lines = result.stdout.trim().split("\n");
    return JSON.parse(lines.at(-1)!);
}

function themeFile(theme : string, file : string) : Result {
    return { file: join(icons(), theme, file) };
}

before(() => {
    dataHome = mkdtempSync(join(tmpdir(), "simpleweather-icons-"));

    writeTheme(THEME, scalableIndex("Test Theme"), [
        "scalable/status/weather-clear.svg",
        "scalable/status/weather-clear-symbolic.svg",
        "scalable/status/weather-severe-alert.svg"
    ]);
    writeTheme(CHILD, scalableIndex("Test Child", `Inherits=${THEME}`), [
        "scalable/status/weather-snow.svg"
    ]);
    writeTheme(SYMBOLIC_ONLY, scalableIndex("Symbolic Only"), [
        "scalable/status/weather-overcast-symbolic.svg"
    ]);
    writeTheme(PIXMAPS, `[Icon Theme]
Name=Pixmaps
Directories=16x16/status,48x48/status

[16x16/status]
Size=16
Type=Fixed

[48x48/status]
Size=48
Type=Fixed
`, [
        "16x16/status/weather-fog.svg",
        "48x48/status/weather-fog.svg"
    ]);
    // Cursor themes have an index.theme too but no icon directories
    writeTheme(CURSORS, "[Icon Theme]\nName=Cursors\nInherits=" + THEME + "\n", [ ]);
});

after(() => {
    rmSync(dataHome, { recursive: true, force: true });
});

test("no icon theme uses the default theme", () => {
    const [ result ] = resolve([ "weather-clear", { } ]);
    assert.equal(result.themed?.[0], "weather-clear");
});

test("chosen icon theme is used for regular and symbolic icons", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-clear", { iconTheme: THEME } ],
        [ "weather-clear", { iconTheme: THEME, symbolic: true } ]
    ), [
        themeFile(THEME, "scalable/status/weather-clear.svg"),
        themeFile(THEME, "scalable/status/weather-clear-symbolic.svg")
    ]);
});

test("night icons fall back to the day icon in the chosen theme", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-clear-night", { iconTheme: THEME } ],
        [ "weather-clear-night", { iconTheme: THEME, symbolic: true } ]
    ), [
        themeFile(THEME, "scalable/status/weather-clear.svg"),
        themeFile(THEME, "scalable/status/weather-clear-symbolic.svg")
    ]);
});

test("missing icons use the existing fallback names in the chosen theme", () => {
    assert.deepStrictEqual(resolve([ "weather-tornado", { iconTheme: THEME } ]), [
        themeFile(THEME, "scalable/status/weather-severe-alert.svg")
    ]);
});

test("regular icons fall back to symbolic icons in the chosen theme", () => {
    assert.deepStrictEqual(resolve([ "weather-overcast", { iconTheme: SYMBOLIC_ONLY } ]), [
        themeFile(SYMBOLIC_ONLY, "scalable/status/weather-overcast-symbolic.svg")
    ]);
});

test("symbolic icons fall back to regular icons in the chosen theme", () => {
    assert.deepStrictEqual(resolve([ "weather-tornado", { iconTheme: THEME, symbolic: true } ]), [
        themeFile(THEME, "scalable/status/weather-severe-alert.svg")
    ]);
});

test("inherited themes are searched", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-snow", { iconTheme: CHILD } ],
        [ "weather-clear", { iconTheme: CHILD } ]
    ), [
        themeFile(CHILD, "scalable/status/weather-snow.svg"),
        themeFile(THEME, "scalable/status/weather-clear.svg")
    ]);
});

test("fixed size icons closest to the requested size are used", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-fog", { iconTheme: PIXMAPS, size: 16 } ],
        [ "weather-fog", { iconTheme: PIXMAPS, size: 64 } ],
        [ "weather-fog", { iconTheme: PIXMAPS, size: 24, scale: 2 } ],
        // Icons that are not on stage yet report a size of 0
        [ "weather-fog", { iconTheme: PIXMAPS, size: 0 } ]
    ), [
        themeFile(PIXMAPS, "16x16/status/weather-fog.svg"),
        themeFile(PIXMAPS, "48x48/status/weather-fog.svg"),
        themeFile(PIXMAPS, "48x48/status/weather-fog.svg"),
        themeFile(PIXMAPS, "16x16/status/weather-fog.svg")
    ]);
});

test("icons missing from the chosen theme use the default theme", () => {
    const [ result ] = resolve([ "weather-storm", { iconTheme: THEME } ]);
    assert.equal(result.themed?.[0], "weather-storm");
});

test("removed and invalid icon themes use the default theme", () => {
    const results = resolve(
        [ "weather-clear", { iconTheme: "simpleweather-test-missing" } ],
        [ "weather-clear", { iconTheme: CURSORS } ],
        [ "weather-clear", { iconTheme: "../" + THEME } ]
    );
    for(const result of results) assert.equal(result.themed?.[0], "weather-clear");
});

test("packaged icons take priority over the chosen theme", () => {
    assert.deepStrictEqual(resolve([ "weather-clear", { iconTheme: THEME, packaged: true } ]), [
        { file: "/extension/icons/weather-clear-symbolic.svg" }
    ]);
});

test("panel icon matches the pop-up icons by default", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-clear", { }, [ Panel.Match, CHILD, { packaged: false, iconTheme: THEME } ] ],
        [ "weather-clear", { }, [ Panel.Match, THEME, { packaged: true, iconTheme: THEME } ] ]
    ), [
        themeFile(THEME, "scalable/status/weather-clear.svg"),
        { file: "/extension/icons/weather-clear-symbolic.svg" }
    ]);
    const [ system ] = resolve([ "weather-clear", { }, [ Panel.Match, THEME, { packaged: false, iconTheme: "" } ] ]);
    assert.equal(system.themed?.[0], "weather-clear");
});

test("panel icon can use packaged icons separately from the pop-up", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-clear", { }, [ Panel.Packaged, THEME, { packaged: false, iconTheme: THEME } ] ]
    ), [
        { file: "/extension/icons/weather-clear-symbolic.svg" }
    ]);
});

test("panel icon can use the default theme separately from the pop-up", () => {
    const results = resolve(
        [ "weather-clear", { }, [ Panel.System, THEME, { packaged: false, iconTheme: THEME } ] ],
        [ "weather-clear", { }, [ Panel.System, THEME, { packaged: true, iconTheme: "" } ] ]
    );
    for(const result of results) assert.equal(result.themed?.[0], "weather-clear");
});

test("panel icon can use its own icon theme", () => {
    assert.deepStrictEqual(resolve(
        [ "weather-overcast", { symbolic: true }, [ Panel.Theme, SYMBOLIC_ONLY, { packaged: true, iconTheme: THEME } ] ],
        [ "weather-clear", { symbolic: true }, [ Panel.Theme, THEME, { packaged: false, iconTheme: SYMBOLIC_ONLY } ] ]
    ), [
        themeFile(SYMBOLIC_ONLY, "scalable/status/weather-overcast-symbolic.svg"),
        themeFile(THEME, "scalable/status/weather-clear-symbolic.svg")
    ]);
});

test("panel icon with a blank theme name uses the default theme", () => {
    const [ result ] = resolve(
        [ "weather-clear", { }, [ Panel.Theme, "", { packaged: false, iconTheme: THEME } ] ]
    );
    assert.equal(result.themed?.[0], "weather-clear");
});
