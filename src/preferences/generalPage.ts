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

import GObject from "gi://GObject";
import Gtk from "gi://Gtk";
import Gio from "gi://Gio";
import Adw from "gi://Adw";
import { gettext as _g } from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";
import {
    WeatherProviderApiKeys,
    WeatherProviderKeys,
    listedProviders,
    provRequiresKey,
    provRequiresHost
} from "../providers/provider.js";
import { OPENWEATHERMAP_API_KEY } from "../providers/openweathermap.js";
import { OPENWEATHERMAP4_NAME } from "../providers/openweathermap4.js";
import { NWS_NAME } from "../providers/nws.js";
import { readGTypeABSS, writeGTypeABSS } from "../config.js";
import { LibSoup } from "../libsoup.js";
import { isNoInternet } from "../utils.js";
import { listIconThemes } from "./iconThemes.js";
import { PanelIconSource } from "../icons.js";
import { MyLocationStatus } from "../myLocationStatus.js";

// Same as MyLocationProvider, which isn't imported since it would load Geoclue here
const MY_LOC_GEOCLUE = 2;
const MY_LOC_DISABLE = 3;

/**
 * @returns GNOME's location settings, or null if this system doesn't have them.
 */
function getSystemLocationSettings() : Gio.Settings | null {
    const id = "org.gnome.system.location";
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup(id, true);
    return schema?.has_key("enabled") ? Gio.Settings.new(id) : null;
}

function setVisibilites(value : boolean, ...widgets : Gtk.Widget[]) {
    for(let w of widgets) w.visible = value;
}

function normalizeApiHost(host : string) : string {
    return host.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

export class GeneralPage extends Adw.PreferencesPage {

    static {
        GObject.registerClass({ GTypeName: "SimpleWeatherGeneralPage" }, this);
    }

    #window : Adw.PreferencesWindow;

    constructor(settings : Gio.Settings, window : Adw.PreferencesWindow) {

        super({
            title: _g("General"),
            icon_name: "preferences-system-symbolic"
        });
        this.#window = window;

        const unitGroup = new Adw.PreferencesGroup({
            title: _g("Units"),
            description: _g("Configure units of measurement")
        });

        const unitPresetUnits = new Gtk.StringList({ strings: [
            _g("US"), _g("UK"), _g("Metric"), _g("Metric (m/s)"), _g("Custom")
        ]});
        const unitPresetFromEnumMap = [ 4, 0, 1, 2, 3 ];
        const curUnitPreset = settings.get_enum("unit-preset");
        const unitPresetRow = new Adw.ComboRow({
            title: _g("Units"),
            model: unitPresetUnits,
            selected: unitPresetFromEnumMap[curUnitPreset]
        });
        // Connecting on this one is done later
        unitGroup.add(unitPresetRow);

        const tempUnits = new Gtk.StringList();
        tempUnits.append(_g("Fahrenheit"));
        tempUnits.append(_g("Celsius"));
        const tempRow = new Adw.ComboRow({
            title: _g("Temperature"),
            model: tempUnits,
            selected: settings.get_enum("temp-unit") - 1,
        });
        tempRow.connect("notify::selected", () => {
            settings.set_enum("temp-unit", tempRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(tempRow);

        const speedUnits = new Gtk.StringList({ strings: [
            "mph", "m/s", "km/h", "Knots", "ft/s", "Beaufort"
        ]});
        const speedRow = new Adw.ComboRow({
            title: _g("Speed"),
            model: speedUnits,
            selected: settings.get_enum("speed-unit") - 1
        });
        speedRow.connect("notify::selected", () => {
            settings.set_enum("speed-unit", speedRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(speedRow);

        const pressureUnits = new Gtk.StringList({ strings: [
            "inHg", "hPa", "mmHg"
        ]});
        const pressureRow = new Adw.ComboRow({
            title: _g("Pressure"),
            model: pressureUnits,
            selected: settings.get_enum("pressure-unit") - 1
        });
        pressureRow.connect("notify::selected", () => {
            settings.set_enum("pressure-unit", pressureRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(pressureRow);

        const rainMeasurementUnits = new Gtk.StringList({ strings: [
            "in", "mm", "cm", "pts"
        ]});
        const rainMeasurementRow = new Adw.ComboRow({
            title: _g("Rain Measurement"),
            model: rainMeasurementUnits,
            selected: settings.get_enum("rain-measurement-unit") - 1
        });
        rainMeasurementRow.connect("notify::selected", () => {
            settings.set_enum("rain-measurement-unit", rainMeasurementRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(rainMeasurementRow);

        const distanceUnits = new Gtk.StringList({ strings: [
            "mi", "km", "ft", "m"
        ]});
        const distanceRow = new Adw.ComboRow({
            title: _g("Distance"),
            model: distanceUnits,
            selected: settings.get_enum("distance-unit") - 1
        });
        distanceRow.connect("notify::selected", () => {
            settings.set_enum("distance-unit", distanceRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(distanceRow);

        const airQualityUnits = new Gtk.StringList({ strings: [
            _g("US AQI"), _g("European AQI")
        ]});
        const airQualityRow = new Adw.ComboRow({
            title: _g("Air Quality"),
            model: airQualityUnits,
            selected: settings.get_enum("air-quality-unit") - 1
        });
        airQualityRow.connect("notify::selected", () => {
            settings.set_enum("air-quality-unit", airQualityRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(airQualityRow);

        // If unit preset is not custom, most unit rows shouldn't be shown
        setVisibilites(curUnitPreset === 0, tempRow, speedRow, pressureRow,
            rainMeasurementRow, distanceRow, airQualityRow);

        // This line automatically reverses the mapping from enum to menu
        const unitPresetInverse = unitPresetFromEnumMap.reduce<number[]>(
            (out, v, i) => (out[v] = i, out), []
        );
        unitPresetRow.connect("notify::selected", () => {
            const val = unitPresetInverse[unitPresetRow.selected];
            setVisibilites(val === 0, tempRow, speedRow, pressureRow,
                rainMeasurementRow, distanceRow, airQualityRow);

            settings.set_enum("unit-preset", val);
            settings.apply();
        });

        const directionUnits = new Gtk.StringList({ strings: [
            _g("Degrees"), _g("Eight-Point Compass"), _g("Arrows")
        ]});
        const directionRow = new Adw.ComboRow({
            title: _g("Direction"),
            model: directionUnits,
            selected: settings.get_enum("direction-unit") - 1
        });
        directionRow.connect("notify::selected", () => {
            settings.set_enum("direction-unit", directionRow.selected + 1);
            settings.apply();
        });
        unitGroup.add(directionRow);

        const simplifyDegreeRow = new Adw.SwitchRow({
            title: _g("Simplify Degree Label"),
            subtitle: _g("Simply show \"\u00B0\" instead of \"\u00B0F\" or \"\u00B0C.\""),
            active: settings.get_boolean("simplify-degree-label")
        });
        simplifyDegreeRow.connect("notify::active", w => {
            settings.set_boolean("simplify-degree-label", w.active);
            settings.apply();
        });
        unitGroup.add(simplifyDegreeRow);
        this.add(unitGroup);

        const weatherServiceGroup = new Adw.PreferencesGroup({
            title: _g("Weather Service"),
            description: _g("Configure how the weather is attained")
        });

        const currentWProv = settings.get_enum("weather-provider") - 1
        const listedWProvs = listedProviders(currentWProv);
        const wProvList = new Gtk.StringList({
            // Add an asterisk to paid providers
            strings: listedWProvs.map(i => {
                let s = WeatherProviderKeys[i];
                if(s === NWS_NAME) s = _g("%s (USA Only)").format(s);
                return provRequiresKey(i) ? s + "*" : s;
            })
        });
        const wProvRow = new Adw.ComboRow({
            title: _g("Weather Provider"),
            model: wProvList,
            selected: listedWProvs.indexOf(currentWProv)
        });
        weatherServiceGroup.add(wProvRow);
        // Rows aren't in provider order, so this maps the selected row to its provider
        const selectedWProv = () => listedWProvs[wProvRow.selected];

        const weatherProviderNotes = [
            _g("The open-source, most privacy-friendly default."),
            _g("Requires an account with a One Call 3.0 subscription."),
            _g("Recommended primarily for users in mainland China. Requires an account."),
            _g("Requires an account with a One Call by Call subscription."),
            _g("Official weather data from the US National Weather Service. USA only.")
        ];
        const weatherProviderNote = new Gtk.Label({
            label: weatherProviderNotes[currentWProv] ?? "",
            wrap: true,
            xalign: 0,
            css_classes: [ "simpleweather-small", "simpleweather-margin-wide" ]
        });
        weatherServiceGroup.add(weatherProviderNote);

        const currentKeyNeeded = provRequiresKey(currentWProv);
        const currentApiKey = this.#getApiKey(settings, currentWProv);
        const apiKeyRow = new Adw.EntryRow({
            title: currentKeyNeeded ? _g("API Key (Required)") : _g("API Key"),
            visible: currentKeyNeeded,
            text: currentApiKey,
            showApplyButton: true
        });
        weatherServiceGroup.add(apiKeyRow);

        const currentHostNeeded = provRequiresHost(currentWProv);
        const currentApiHost = this.#getApiHost(settings, currentWProv);
        const apiHostRow = new Adw.EntryRow({
            title: currentHostNeeded ? _g("API Host (Required)") : _g("API Host"),
            visible: currentHostNeeded,
            text: currentApiHost,
            showApplyButton: true
        });
        weatherServiceGroup.add(apiHostRow);

        const isQWeatherSelected = () =>
            WeatherProviderApiKeys[selectedWProv()] === "QWeather";
        const validateCredentialsRow = new Adw.ActionRow({
            title: _g("Validate Credentials"),
            visible: isQWeatherSelected()
        });
        const validateCredentialsButton = new Gtk.Button({
            label: _g("Validate"),
            valign: Gtk.Align.CENTER
        });
        validateCredentialsRow.add_suffix(validateCredentialsButton);
        validateCredentialsRow.set_activatable_widget(validateCredentialsButton);
        weatherServiceGroup.add(validateCredentialsRow);

        const updateValidateCredentialsRow = () => {
            const i = selectedWProv();
            validateCredentialsRow.visible = isQWeatherSelected();
            validateCredentialsRow.sensitive =
                apiKeyRow.text.trim() === this.#getApiKey(settings, i) &&
                normalizeApiHost(apiHostRow.text) ===
                    normalizeApiHost(this.#getApiHost(settings, i));
        };

        apiKeyRow.connect("changed", updateValidateCredentialsRow);
        apiHostRow.connect("changed", updateValidateCredentialsRow);
        apiKeyRow.connect("apply", () => {
            this.#setApiKey(settings, apiKeyRow, selectedWProv());
            updateValidateCredentialsRow();
        });
        apiHostRow.connect("apply", () => {
            this.#setApiHost(settings, apiHostRow, selectedWProv());
            updateValidateCredentialsRow();
        });

        validateCredentialsButton.connect("clicked", () => {
            const i = selectedWProv();
            const key = this.#getApiKey(settings, i);
            const host = this.#getApiHost(settings, i);
            this.#validateQWeatherCreds(key, host).then(msg => {
                if(msg !== null) {
                    const alert = new Gtk.AlertDialog({
                        message: _g("API Credentials Warning"),
                        detail: msg
                    });
                    alert.show(this.#window);
                }
            });
        });

        wProvRow.connect("notify::selected", () => {
            const i = selectedWProv();

            settings.set_enum("weather-provider", i + 1);
            settings.apply();
            weatherProviderNote.label = weatherProviderNotes[i] ?? "";

            const keyNeeded = provRequiresKey(i);
            apiKeyRow.title = keyNeeded ? _g("API Key (Required)") : _g("API Key");
            apiKeyRow.visible = keyNeeded;
            apiKeyRow.text = this.#getApiKey(settings, i);

            const hostNeeded = provRequiresHost(i);
            apiHostRow.title = hostNeeded ? _g("API Host (Required)") : _g("API Host");
            apiHostRow.visible = hostNeeded;
            apiHostRow.text = this.#getApiHost(settings, i);

            updateValidateCredentialsRow();
        });
        updateValidateCredentialsRow();

        this.add(weatherServiceGroup);

        const myLocGroup = new Adw.PreferencesGroup({
            title: _g("My Location"),
            description: _g("Configure how your location is found")
        });

        const myLocProvs = new Gtk.StringList();
        myLocProvs.append(`${_g("Online")} - ipapi.co`);
        myLocProvs.append(`${_g("Online")} - IPinfo`);
        myLocProvs.append(`${_g("Online")} - ip.sb`);
        myLocProvs.append(`${_g("System")} - Geoclue`);
        myLocProvs.append(_g("Disable"));
        const myLocProvFromEnum = [ 0x0, 1, 3, 4, 0, 2 ];
        const myLocRow = new Adw.ComboRow({
            title: _g("Provider"),
            model: myLocProvs,
            selected: myLocProvFromEnum[settings.get_enum("my-loc-provider")]
        });
        // Success is only shown for a result the extension stored after the provider was
        // changed here, so opening Preferences or an old result doesn't show it
        let myLocChangedTo : number | null = null;
        let myLocHasNewResult = false;
        myLocRow.connect("notify::selected", () => {
            const myLocProvToEnum = [ 4, 1, 5, 2, 3 ];
            myLocChangedTo = myLocProvToEnum[myLocRow.selected];
            myLocHasNewResult = false;
            settings.set_enum("my-loc-provider", myLocChangedTo);
            settings.apply();
        });
        myLocGroup.add(myLocRow);

        // Shows whether the extension could find the location with this provider
        const myLocStatusRow = new Adw.ActionRow({ use_markup: false, visible: false });
        const myLocStatusIcon = new Gtk.Image();
        const myLocStatusSpinner = new Gtk.Spinner();
        myLocStatusRow.add_prefix(myLocStatusIcon);
        myLocStatusRow.add_prefix(myLocStatusSpinner);
        myLocGroup.add(myLocStatusRow);

        // Geoclue is denied when location is turned off, so this can be warned about right away
        const sysLocSettings = getSystemLocationSettings();

        const updateMyLocStatus = () => {
            const provider = settings.get_enum("my-loc-provider");
            const [statusProvider, status] = settings.get_value("my-loc-status")
                .deepUnpack() as [number, string];

            let title : string | null = null;
            let subtitle = "";
            let checking = false;
            let success = false;
            if(provider === MY_LOC_GEOCLUE && sysLocSettings?.get_boolean("enabled") === false) {
                title = _g("Location is turned off in Settings");
                subtitle = _g("Turn it on in the Privacy settings, or try an Online provider instead.");
            }
            // The status is from the extension's last lookup, which may have used another provider
            else if(provider !== MY_LOC_DISABLE && statusProvider === provider) {
                switch(status) {
                    case MyLocationStatus.Checking:
                        title = _g("Checking My Location…");
                        checking = true;
                        break;
                    case MyLocationStatus.Ok:
                        if(myLocHasNewResult && provider === myLocChangedTo) {
                            title = _g("Found your location");
                            success = true;
                        }
                        break;
                    case MyLocationStatus.Timeout:
                        title = _g("Geoclue couldn't find your location");
                        subtitle = _g("Try an Online provider instead.");
                        break;
                    case MyLocationStatus.Unavailable:
                        title = _g("Location unavailable or permission not granted.");
                        subtitle = _g("Try an Online provider instead.");
                        break;
                    case MyLocationStatus.Error:
                        title = _g("My Location didn't work");
                        subtitle = _g("Check the system log for details, or try a different provider.");
                        break;
                }
            }

            myLocStatusRow.visible = title !== null;
            myLocStatusRow.title = title ?? "";
            myLocStatusRow.subtitle = subtitle;
            myLocStatusIcon.visible = !checking;
            myLocStatusIcon.icon_name = success ? "object-select-symbolic" : "dialog-warning-symbolic";
            myLocStatusIcon.set_css_classes([ success ? "success" : "warning" ]);
            myLocStatusSpinner.visible = checking;
            myLocStatusSpinner.spinning = checking;
        };
        settings.connect("changed", (_, key) => {
            if(key === "my-loc-status") {
                // The extension may write checking and then the result faster than they're
                // read here, so any write for the new provider counts as a new result
                const [statusProvider] = settings.get_value("my-loc-status")
                    .deepUnpack() as [number, string];
                if(statusProvider === myLocChangedTo) myLocHasNewResult = true;
            }
            if(key === "my-loc-provider" || key === "my-loc-status") updateMyLocStatus();
        });
        if(sysLocSettings) {
            const id = sysLocSettings.connect("changed::enabled", updateMyLocStatus);
            this.connect("destroy", () => sysLocSettings.disconnect(id));
        }
        updateMyLocStatus();

        const myLocRefresh = new Adw.SpinRow({
            title: _g("Refresh Interval (Minutes)"),
            adjustment: new Gtk.Adjustment({
                lower: 10.0,
                upper: 10000,
                step_increment: 5.0,
                page_increment: 30.0,
                value: settings.get_double("my-loc-refresh-min")
            })
        });
        myLocRefresh.connect("notify::value", () => {
            settings.set_double("my-loc-refresh-min", myLocRefresh.value);
            settings.apply();
        });
        myLocGroup.add(myLocRefresh);

        this.add(myLocGroup);

        const a11yGroup = new Adw.PreferencesGroup({
            title: _g("Accessibility"),
            description: _g("Configure accessibility features")
        });
        const hiContrastRow = new Adw.SwitchRow({
            title: _g("High Contrast"),
            active: settings.get_boolean("high-contrast")
        });
        hiContrastRow.connect("notify::active", () => {
            settings.set_boolean("high-contrast", hiContrastRow.active);
            settings.apply();
        });
        a11yGroup.add(hiContrastRow);
        this.add(a11yGroup);

        const panelGroup = new Adw.PreferencesGroup({
            title: _g("Panel"),
            description: _g("Configure the panel")
        });

        const panelBoxModel = new Gtk.StringList({ strings: [
            _g("Right"), _g("Center"), _g("Left")
        ]});
        const panelBoxRow = new Adw.ComboRow({
            title: _g("Side of Panel"),
            model: panelBoxModel,
            selected: settings.get_enum("panel-box")
        });
        panelBoxRow.connect("notify::selected", () => {
            settings.set_enum("panel-box", panelBoxRow.selected);
            // Auto-adjust panel offset based on panel position
            const offsetValues = [0, 50, 100];
            settings.set_double("panel-offset", offsetValues[panelBoxRow.selected]);
            settings.apply();
        });
        panelGroup.add(panelBoxRow);
        const panelPriorityRow = new Adw.SpinRow({
            title: _g("Order in Panel"),
            adjustment: new Gtk.Adjustment({
                lower: -10000,
                upper: 10000,
                step_increment: 1,
                page_increment: 3,
                value: settings.get_int64("panel-priority")
            })
        });
        panelPriorityRow.connect("notify::value", () => {
            const int64 = Math.round(panelPriorityRow.value);
            settings.set_int64("panel-priority", int64);
            settings.apply();
        });
        panelGroup.add(panelPriorityRow);

        const panelOffsetRow = new Adw.ActionRow({
            title: _g("Pop-Up Offset"),
            subtitle: _g("Horizontal pop-up offset from 0–100.")
        });
        const OFFSET_STEP = 5;
        const panelOffsetScale = new Gtk.Scale({
            orientation: Gtk.Orientation.HORIZONTAL,
            adjustment: new Gtk.Adjustment({
                lower: -100.0,
                upper: 0.0,
                step_increment: 5.0,
                page_increment: 10.0,
                value: -settings.get_double("panel-offset")
            }),
            digits: 0,
            round_digits: OFFSET_STEP,
            draw_value: true, // show the number bubble/value
            hexpand: true
        });
        for(const i of [ 0, -50, -100 ]) {
            panelOffsetScale.add_mark(i, Gtk.PositionType.BOTTOM, null);
        }

        panelOffsetRow.add_suffix(panelOffsetScale);
        panelOffsetRow.set_activatable_widget(panelOffsetScale);
        panelOffsetScale.adjustment.connect("value-changed", a => {
            if(a.value % OFFSET_STEP !== 0) {
                a.value = Math.round(a.value / OFFSET_STEP) * OFFSET_STEP;
            }
            const offset = -a.value;
            if(settings.get_double("panel-offset") === offset) return;
            settings.set_double("panel-offset", offset);
            settings.apply();
        });
        // Update UI when offset is changed by panel position setting
        settings.connect("changed", (_, key) => {
            if(key === "panel-offset") {
                const v = settings.get_double("panel-offset");
                panelOffsetScale.adjustment.value = -v;
            }
        });
        panelGroup.add(panelOffsetRow);

        const showRefreshButton = new Adw.SwitchRow({
            title: _g("Show Refresh Button"),
            active: settings.get_boolean("show-refresh-button")
        });
        showRefreshButton.connect("notify::active", w => {
            const val = w.active;
            settings.set_boolean("show-refresh-button", val);
            settings.apply();
        });
        panelGroup.add(showRefreshButton);

        const hideErrPopupRow = new Adw.SwitchRow({
            title: _g("Hide Error Popup"),
            subtitle: _g("If the popup just says Error, don't even show it."),
            active: settings.get_boolean("hide-err-popup")
        });
        hideErrPopupRow.connect("notify::active", w => {
            const val = w.active;
            settings.set_boolean("hide-err-popup", val);
            settings.apply();
        });
        panelGroup.add(hideErrPopupRow);

        const hideStockWeatherRow = new Adw.SwitchRow({
            title: _g("Hide GNOME Weather in Date Menu"),
            subtitle: _g("Remove the built-in weather section shown under the calendar."),
            active: settings.get_boolean("hide-stock-weather")
        });
        hideStockWeatherRow.connect("notify::active", w => {
            settings.set_boolean("hide-stock-weather", w.active);
            settings.apply();
        });
        panelGroup.add(hideStockWeatherRow);

        this.add(panelGroup);

        const iconsGroup = new Adw.PreferencesGroup({
            title: _g("Icons"),
            description: _g("Configure the weather icons")
        });

        // Both icon theme rows list the same installed themes
        const iconThemeOptions = listIconThemes();
        const iconThemeNames = iconThemeOptions.map(option => option.name);
        const iconThemeLabels = iconThemeOptions.map(option => option.label);
        const savedIconTheme = settings.get_string("icon-theme-name");
        const savedPanelIconTheme = settings.get_string("panel-icon-theme-name");
        // Keep saved themes selectable even if they are temporarily unavailable.
        for(const saved of [ savedIconTheme, savedPanelIconTheme ]) {
            if(saved && !iconThemeNames.includes(saved)) {
                iconThemeNames.push(saved);
                iconThemeLabels.push(saved);
            }
        }

        // Packaged is first and is stored in always-packaged-icons,
        // then System Default and the icon themes are stored in icon-theme-name
        const ICON_THEME_FIRST = 2;
        const iconThemeRow = new Adw.ComboRow({
            title: _g("Icon Theme"),
            subtitle: _g("Icon theme used for weather icons. *Packaged uses the icons included with the extension."),
            model: Gtk.StringList.new([ _g("Packaged*"), _g("System Default"), ...iconThemeLabels ]),
            selected: settings.get_boolean("always-packaged-icons") ? 0
                : savedIconTheme ? iconThemeNames.indexOf(savedIconTheme) + ICON_THEME_FIRST
                : 1
        });
        iconThemeRow.connect("notify::selected", (w : Adw.ComboRow) => {
            if(w.selected === 0) {
                settings.set_boolean("always-packaged-icons", true);
                settings.apply();
                return;
            }
            const name = w.selected === 1 ? "" : iconThemeNames[w.selected - ICON_THEME_FIRST];
            if(name === undefined) return;
            settings.set_boolean("always-packaged-icons", false);
            settings.set_string("icon-theme-name", name);
            settings.apply();
        });
        iconsGroup.add(iconThemeRow);

        const usePopupSymbolicRow = new Adw.SwitchRow({
            title: _g("Use Symbolic Icons in Pop-Up"),
            active: settings.get_boolean("symbolic-icons-popup")
        });
        usePopupSymbolicRow.connect("notify::active", () => {
            const val = usePopupSymbolicRow.active;
            settings.set_boolean("symbolic-icons-popup", val);
            settings.apply();
        });
        iconsGroup.add(usePopupSymbolicRow);

        // Packaged icons are all symbolic so the switch would do nothing
        const updatePopupSymbolicSensitive = () => {
            usePopupSymbolicRow.sensitive = !settings.get_boolean("always-packaged-icons");
        };
        updatePopupSymbolicSensitive();
        settings.connect("changed", (_, key) => {
            if(key === "always-packaged-icons") updatePopupSymbolicSensitive();
        });

        // The first rows match the PanelIconSource values,
        // then the icon themes are stored in panel-icon-theme-name
        const PANEL_ICON_THEME_FIRST = PanelIconSource.Theme;
        const savedPanelSource = settings.get_enum("panel-icon-source");
        const panelIconThemeRow = new Adw.ComboRow({
            title: _g("Panel Icon Theme"),
            subtitle: _g("Icon theme used for the weather icon in the panel."),
            model: Gtk.StringList.new([
                _g("Same as Icon Theme"), _g("Packaged*"), _g("System Default"), ...iconThemeLabels
            ]),
            selected: savedPanelSource !== PanelIconSource.Theme ? savedPanelSource
                : savedPanelIconTheme ? iconThemeNames.indexOf(savedPanelIconTheme) + PANEL_ICON_THEME_FIRST
                : PanelIconSource.System
        });
        panelIconThemeRow.connect("notify::selected", (w : Adw.ComboRow) => {
            if(w.selected < PANEL_ICON_THEME_FIRST) {
                settings.set_enum("panel-icon-source", w.selected);
                settings.apply();
                return;
            }
            const name = iconThemeNames[w.selected - PANEL_ICON_THEME_FIRST];
            if(name === undefined) return;
            settings.set_enum("panel-icon-source", PanelIconSource.Theme);
            settings.set_string("panel-icon-theme-name", name);
            settings.apply();
        });
        iconsGroup.add(panelIconThemeRow);

        const useSymbolicRow = new Adw.SwitchRow({
            title: _g("Use Symbolic Icons in Panel"),
            active: settings.get_boolean("symbolic-icons-panel")
        });
        useSymbolicRow.connect("notify::active", () => {
            const val = useSymbolicRow.active;
            settings.set_boolean("symbolic-icons-panel", val);
            settings.apply();
        });
        iconsGroup.add(useSymbolicRow);

        // Packaged icons are all symbolic so the switch would do nothing
        const updatePanelSymbolicSensitive = () => {
            const panelSource = settings.get_enum("panel-icon-source");
            const panelPackaged = panelSource === PanelIconSource.Packaged
                || (panelSource === PanelIconSource.Match && settings.get_boolean("always-packaged-icons"));
            useSymbolicRow.sensitive = !panelPackaged;
        };
        updatePanelSymbolicSensitive();
        settings.connect("changed", (_, key) => {
            if(key === "panel-icon-source" || key === "always-packaged-icons") {
                updatePanelSymbolicSensitive();
            }
        });

        this.add(iconsGroup);
    }

    #getApiKey(settings : Gio.Settings, providerIndex : number) : string {
        const map = readGTypeABSS(settings.get_value("api-keys"));
        const key = WeatherProviderApiKeys[providerIndex];
        return map.get(key) ?? "";
    }

    #getApiHost(settings : Gio.Settings, providerIndex : number) : string {
        const map = readGTypeABSS(settings.get_value("api-hosts"));
        const key = WeatherProviderApiKeys[providerIndex];
        return map.get(key) ?? "";
    }

    #setApiKey(settings : Gio.Settings, apiKeyRow : Adw.EntryRow, providerIndex : number) {
        const v = apiKeyRow.text.trim();
        const k = WeatherProviderApiKeys[providerIndex];

        const map = readGTypeABSS(settings.get_value("api-keys"));
        if(v.length > 0) map.set(k, v);
        else map.delete(k);

        const gtype = writeGTypeABSS(map);
        settings.set_value("api-keys", gtype);
        settings.apply();

        if(k === OPENWEATHERMAP_API_KEY) {
            // Both versions share the key, so check it with the selected one
            const isV4 = WeatherProviderKeys[providerIndex] === OPENWEATHERMAP4_NAME;
            const validation = isV4 ? this.#validateOwm4Key(v) : this.#validateOwm3Key(v);
            validation.then(msg => {
                if(msg !== null) {
                    const alert = new Gtk.AlertDialog({
                        message: _g("API Key Warning"),
                        detail: msg
                    });
                    alert.show(this.#window);
                }
            });
        }
    }

    #setApiHost(settings : Gio.Settings, apiHostRow : Adw.EntryRow, providerIndex : number) {
        const v = normalizeApiHost(apiHostRow.text);
        const k = WeatherProviderApiKeys[providerIndex];

        const map = readGTypeABSS(settings.get_value("api-hosts"));
        if(v.length > 0) map.set(k, v);
        else map.delete(k);

        const gtype = writeGTypeABSS(map);
        settings.set_value("api-hosts", gtype);
        settings.apply();
        apiHostRow.text = v;

        // For QWeather, there are no guarantees given on the API host:
        // https://dev.qweather.com/en/docs/configuration/api-host/
    }

    #validateOwm3Key(key : string) : Promise<string | null> {
        return this.#validateOwmKey(
            "https://api.openweathermap.org/data/3.0/onecall",
            {
                "lat": "40.73", "lon": "-73.93",
                "exclude": "current,minutely,hourly,daily,alerts",
                "appid": key
            },
            _g("Key is invalid or is not subscribed to the One Call 3.0 API.")
        );
    }

    #validateOwm4Key(key : string) : Promise<string | null> {
        // 4.0 can't exclude everything, so this asks for the smallest endpoint
        return this.#validateOwmKey(
            "https://api.openweathermap.org/data/4.0/onecall/current",
            { "lat": "40.73", "lon": "-73.93", "appid": key },
            _g("Key is invalid or is not subscribed to the One Call by Call plan.")
        );
    }

    /**
     * Returns an error message, or null if valid or unable to validate.
     */
    async #validateOwmKey(url : string, params : Record<string, string>,
        invalidMsg : string) : Promise<string | null> {

        const soup = new LibSoup();
        try {
            const resp = await soup.fetchJson(url, params);

            if(resp.status === 401) return invalidMsg;
            else return null;
        } catch(e) {
            if(isNoInternet(e)) return null;
            else return _g("Error when validating API Key: %s").format(e?.toString() ?? _g("Unknown Error"));
        } finally {
            soup.free();
        }
    }

    /**
     * Returns an error message for invalid QWeather credentials, or null otherwise.
     */
    async #validateQWeatherCreds(key : string, host : string) : Promise<string | null> {
        const normalizedHost = normalizeApiHost(host);
        if(!normalizedHost) return _g("Host is required.");
        const soup = new LibSoup();
        try {
            const resp = await soup.fetchJson(
                `https://${normalizedHost}/weather/v1/current/39.92/116.41`,
                { },
                false,
                { "X-QW-Api-Key": key }
            );

            if(resp.status === 401) return _g("Key or host is invalid.");

            const error = resp.body?.error;
            const invalidHost = error?.title === "Invalid Host" ||
                (typeof error?.type === "string" && error.type.endsWith("#invalid-host"));
            if(resp.status === 403 && invalidHost) return _g("Host is invalid.");

            return null;
        } catch(e) {
            // We can error on NoInternet because this is a manually triggered action
            if(isNoInternet(e)) return _g("No Internet");
            else if(e instanceof SyntaxError) return _g("The API Host returned an invalid response.");
            else return _g("Error when validating credentials.");
        } finally {
            soup.free();
        }
    }

}
