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

import Clutter from "gi://Clutter";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import St from 'gi://St';
import { Extension } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { createProvider, Provider } from "./providers/provider.js";
import { LibSoup } from "./libsoup.js";
import { Config, PanelIconPosition } from "./config.js";
import { Weather } from "./weather.js";
import { delayTask, isNoInternet } from "./utils.js";
import { displayTime, initLocales } from "./lang.js";
import { checkMyLocation, freeMyLocation, setUpMyLocation } from "./myLocation.js";
import { MyLocationStatus } from "./myLocationStatus.js";
import { setUpGettext, gettext as _g } from "./gettext.js";
import { gettext as shellGettext } from "resource:///org/gnome/shell/extensions/extension.js";
import { Popup } from "./popup.js";
import { PopupMenu } from "resource:///org/gnome/shell/ui/popupMenu.js";
import { showWelcome, showManualConfig, closeDialogs } from "./welcome.js";
import { setFirstTimeConfig } from "./autoConfig.js";
import { displayDetail } from "./details.js";
import { theme, themeInitAll, themeRemoveAll } from "./theme.js";
import {
    THEME_DEFAULT_ICON_SIZE,
    clearIconThemeCache,
    getPanelIconSource,
    updatePanelWeatherIcon
} from "./icons.js";
import { AutoConfigFailError, FriendlyError, UnsupportedLocationError } from "./errors.js";
import { boxOrientation } from "./clutterutils.js";
import { hideStockWeather, restoreStockWeather } from "./stockWeather.js";

const FAIL_RETRIES : number = 10;

export default class SimpleWeatherExtension extends Extension {

    #gsettings? : Gio.Settings;
    #indicator? : PanelMenu.Button;
    #panelLabel? : St.Label;
    #secondPanelLabel? : St.Label;
    #panelIcon? : St.Icon;
    #popup? : Popup;
    #hasAddedIndicator : boolean = false;
    #sunTimeLabel? : St.Label;
    #sunTimeIcon? : St.Icon;

    #cachedWeather? : Weather;
    #config? : Config;
    #libsoup? : LibSoup;
    #provider? : Provider;

    #fetchLoopId? : number;
    readonly #delayedFetches = new Map<number, () => void>();
    #waitLayoutId? : number;

    #networkMonitor? : Gio.NetworkMonitor;
    #networkChangedId? : number;
    /** True when the last fetch failed for lack of a connection and hasn't been retried. */
    #awaitingNetwork : boolean = false;

    /** Incremented on each disable so an in-progress async enable can tell it's stale. */
    #enableGeneration : number = 0;
    #resolverFailCount : number = 0;
    #indicIsErrored : boolean = false;
    #disabled : boolean = false;

    /**
     * Waits for the layout manager's starting up property to be false.
     * @returns True if layout manager is done, otherwise false if wait is aborted.
     */
    async #waitForLayoutMan() : Promise<boolean> {
        if(!Main.layoutManager._startingUp) return true;
        if(this.#waitLayoutId) {
            throw new Error("Cannot wait for layout twice at once.");
        }

        return new Promise<boolean>(resolve => {
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
                if (!Main.layoutManager._startingUp) {
                    this.#waitLayoutId = undefined;
                    resolve(true);
                    return GLib.SOURCE_REMOVE;
                }
                else return GLib.SOURCE_CONTINUE;
            });
            this.#waitLayoutId = id;
        });
    }

    /**
     * Called by GNOME Extensions when this extension is enabled.
     * This is the entry point.
     */
    enable() {
        // Set up a couple necessaary things already
        this.#disabled = false;
        setUpGettext(shellGettext);
        this.#gsettings = this.getSettings();
        initLocales();
        // Call an async enable method
        this.#asyncEnable().catch(e => {
            console.error(e);
            throw e;
        });
    }

    async #asyncEnable() {
        // If the extension is disabled (and maybe re-enabled) during an await,
        // this enable must stop or it would set up a second copy of everything
        const generation = this.#enableGeneration;
        const isStale = () => generation !== this.#enableGeneration;

        // First wait for the layout manager or the layout won't show
        await this.#waitForLayoutMan();
        if(isStale()) return;
        // Show welcome screen if user's never seen it
        if(!this.#gsettings!.get_boolean("is-activated")) {
            const shouldContinue = await showWelcome();
            // If the user clicked abort, abort enabling
            if(isStale() || !shouldContinue) return;
            // Otherwise mark the welcome screen as accepted
            this.#gsettings!.set_boolean("is-activated", true);

            // They both need basic setup, but set first time config
            // requires basic setup before running
            this.#basicSetup();
            try {
                await setFirstTimeConfig(this.#gsettings!);
            } catch(e) {
                // Disabling frees what the config was using, so its errors don't matter
                if(isStale()) return;
                if(e instanceof AutoConfigFailError) {
                    console.warn("Automatic configuration failed during first-time setup.");
                    await showManualConfig(this.openPreferences.bind(this));
                } else throw e;
            }
            if(isStale()) return;
        }
        else this.#basicSetup();

        // Continue on like normal
        this.#enablePastWelcome();
    }

    #basicSetup() {
        // Set everything up
        // Gettext and gsettings are already set up
        const sysSettings = Gio.Settings.new("org.gnome.desktop.interface");
        this.#config = new Config(this.#gsettings!, sysSettings);
        this.#libsoup = new LibSoup();
        this.#provider = createProvider(this.#libsoup, this.#config);
        setUpMyLocation(this.#libsoup, this.#config);
    }

    #createIndicator() : PanelMenu.Button {
        const menuOffset = this.#config!.getPanelOffset();
        const indic = new PanelMenu.Button(menuOffset, "Weather", false);
        this.#popup = new Popup({
            config: this.#config!,
            metadata: this.metadata,
            openPreferences: this.openPreferences.bind(this),
            menu: indic.menu as PopupMenu,
            settings: this.#gsettings!,
            refreshWeather: this.#updateWeatherAsync.bind(this)
        });

        const layout = new St.BoxLayout({
            ...boxOrientation(Clutter.Orientation.HORIZONTAL),
            style_class: "simpleweather-panel-box"
        });

        const hasDetail1 = this.#config!.getPanelDetail() != null;
        const hasDetail2 = this.#config!.getSecondaryPanelDetail() !== null;
        const showIcon = this.#config!.getShowPanelIcon();

        this.#panelLabel = hasDetail1 ? new St.Label({
            text: "...",
            y_align: Clutter.ActorAlign.CENTER,
            y_expand: true
        }) : undefined;
        this.#secondPanelLabel = hasDetail2 ? new St.Label({
            text: "...",
            y_align: Clutter.ActorAlign.CENTER,
            y_expand: true,
            style_class: "simpleweather-second-panel-label"
        }) : undefined;
        this.#panelIcon = showIcon ? new St.Icon({
            icon_name: "view-refresh-symbolic",
            y_align: Clutter.ActorAlign.CENTER,
            style_class: "system-status-icon simpleweather-panel-icon"
        }) : undefined;
        this.#sunTimeLabel = new St.Label({
            text: "...",
            y_align: Clutter.ActorAlign.CENTER,
            y_expand: true,
            style: "padding-left: 8px;"
        });
        this.#sunTimeIcon = new St.Icon({
            icon_name: "daytime-sunset-symbolic",
            style_class: "system-status-icon simpleweather-panel-sun-icon"
        });

        const iconBefore = this.#config!.getPanelIconPosition() === PanelIconPosition.Before;
        if(this.#panelIcon && iconBefore) layout.add_child(this.#panelIcon);
        if(this.#panelLabel) layout.add_child(this.#panelLabel);
        if(this.#secondPanelLabel) layout.add_child(this.#secondPanelLabel);
        if(this.#panelIcon && !iconBefore) layout.add_child(this.#panelIcon);
        if(this.#config!.getShowSunTime()) {
            layout.add_child(this.#sunTimeLabel);
            layout.add_child(this.#sunTimeIcon);
        }
        indic.add_child(layout);

        const actor = (indic.menu as PopupMenu).box;
        theme(actor, "menu");
        // @ts-ignore
        indic.menu.connect("open-state-changed", (_, isOpen : boolean) => {
            if(isOpen) actor.add_style_class_name("swa-open");
            else actor.remove_style_class_name("swa-open");
        });

        const themeName = this.#config!.getTheme();
        if(themeName) themeInitAll(indic.menu.actor, themeName);
        return indic;
    }

    #enablePastWelcome() {
        // This is normal extension enabling now
        
        // Add the menu into the top bar
        this.#indicator = this.#createIndicator();
        // #indicator is added to panel in #updateGui

        // Set up a timer to refresh the weather on repeat
        this.#fetchLoopId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            15 * 60,
            this.#updateWeather.bind(this)
        );

        // Retry a fetch that failed for lack of a connection once it's back
        this.#networkMonitor = Gio.NetworkMonitor.get_default();
        this.#networkChangedId = this.#networkMonitor.connect(
            // @ts-expect-error bad typings
            "network-changed",
            (_ : Gio.NetworkMonitor, available : boolean) => this.#onNetworkChanged(available)
        );

        // Some settings require the weather to be re-fetched
        this.#config!.onMainLocationChanged(this.#updateWeather.bind(this));
        this.#config!.onMyLocationProviderChanged(this.#updateWeather.bind(this));
        // Lets Preferences warn if the new provider doesn't work, even when
        // My Location isn't the main location so the weather doesn't look it up
        this.#config!.onMyLocationProviderChanged(checkMyLocation);
        this.#config!.onApiKeysChanged(this.#updateWeather.bind(this));
        this.#config!.onWeatherProviderChanged(() => {
            this.#provider = createProvider(this.#libsoup!, this.#config!);
            this.#updateWeather();
        });
        // Some settings just require a GUI update
        this.#config!.onAnyUnitChanged(this.#updateGui.bind(this));
        this.#config!.onDetailsListChanged(this.#updateGui.bind(this));
        this.#config!.onClassicDetailsListChanged(this.#updateGui.bind(this));
        this.#config!.onCompactDetailsListChanged(this.#updateGui.bind(this));
        this.#config!.onSymbolicIconsChanged(this.#updateGui.bind(this));
        this.#config!.onSymbolicIconsPopupChanged(this.#updateGui.bind(this));
        this.#config!.onAlwaysPackagedIconsChanged(this.#updateGui.bind(this));
        this.#config!.onIconThemeNameChanged(this.#updateGui.bind(this));
        this.#config!.onPanelIconThemeChanged(this.#updateGui.bind(this));
        this.#config!.onPopupLayoutChanged(layout => this.#popup?.setLayout(layout));
        // Some require extra stuff
        this.#config!.onShowSunTimeChanged(b => {
            if(!this.#indicator) return;
            const layout = this.#indicator!.get_first_child()!;
            if (b) {
                layout.add_child(this.#sunTimeLabel!);
                layout.add_child(this.#sunTimeIcon!);
            }
            else {
                layout.remove_child(this.#sunTimeLabel!);
                layout.remove_child(this.#sunTimeIcon!);
            }
        });
        this.#config!.onShowSunTimeAsCountdownChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onPanelDetailChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onSecondaryPanelDetailChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onShowPanelIconChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onPanelIconPositionChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onPanelPositionChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onPanelOffsetChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onThemeChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onHighContrastChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onHighlightDetailValuesChanged(this.#rebuildIndicator.bind(this));
        this.#config!.onShowRefreshButtonChanged(this.#rebuildIndicator.bind(this));
        if(this.#config!.getHideStockWeather()) hideStockWeather();
        this.#config!.onHideStockWeatherChanged(hide => {
            if(hide) hideStockWeather();
            else restoreStockWeather();
        });

        // GNOME Settings
        this.#config!.onIs24HourClockChanged(this.#updateGui.bind(this));

        // First weather fetch
        this.#updateWeather();
        // Finish a check that was cut off by disabling, like when the screen locks
        if(this.#config!.getMyLocationStatus()[1] === MyLocationStatus.Checking) checkMyLocation();
    }

    #rebuildIndicator() {
        this.#destroyIndicator();
        this.#indicator = this.#createIndicator();
        this.#updateGui();
    }

    #destroyIndicator() {
        this.#popup?.destroy();
        this.#popup = undefined;
        this.#indicator?.destroy();
        this.#indicator = undefined;
        this.#hasAddedIndicator = false;
    }

    /**
     * Called by GNOME Extensions when this extension is disabled.
     * Everything must be manually freed since this class may not be
     * garbage-collected.
     */
    disable() {
        this.#disabled = true;
        this.#enableGeneration++;
        if(this.#fetchLoopId) GLib.source_remove(this.#fetchLoopId);
        this.#fetchLoopId = undefined;
        // The monitor is a shared singleton, so only disconnect from it
        if(this.#networkChangedId) this.#networkMonitor?.disconnect(this.#networkChangedId);
        this.#networkChangedId = undefined;
        this.#networkMonitor = undefined;
        this.#awaitingNetwork = false;
        for(const [id, resolve] of this.#delayedFetches) {
            GLib.source_remove(id);
            resolve();
        }
        this.#delayedFetches.clear();
        if(this.#waitLayoutId) GLib.source_remove(this.#waitLayoutId);
        this.#waitLayoutId = undefined;
        // Left open, a first-time setup dialog would outlive the extension
        closeDialogs();
        restoreStockWeather();

        this.#panelIcon = undefined;
        this.#panelLabel = undefined;
        this.#secondPanelLabel = undefined;

        this.#sunTimeIcon?.destroy();
        this.#sunTimeIcon = undefined;
        this.#sunTimeLabel?.destroy();
        this.#sunTimeLabel = undefined;

        this.#destroyIndicator();

        this.#gsettings = undefined;
        this.#libsoup?.free();
        this.#libsoup = undefined;
        this.#config?.free();
        this.#config = undefined;

        freeMyLocation();
        clearIconThemeCache();
        this.#provider = undefined;
        this.#cachedWeather = undefined;
    }

    #updateWeather() {
        this.#updateWeatherAsync();
        return GLib.SOURCE_CONTINUE;
    }

    #onNetworkChanged(available : boolean) {
        if(!available || !this.#awaitingNetwork) return;
        // A boot retry is already scheduled and will fetch shortly
        if(this.#delayedFetches.size > 0) return;

        // Clear the flag first so that more network changes while this fetch
        // is in flight don't start more fetches; it's set again if this fails
        this.#awaitingNetwork = false;
        this.#updateWeatherAsync();
    }

    async #handleErr(err : unknown) : Promise<void> {
        // This happens on boot presumably when things are loaded
        // out of order, try max 10 times
        //
        // This tries for just over a minute, which should be plenty of time for
        // Wi-Fi to start
        //
        // Fail count never resets so that if repeatedly trying to connect fails once
        // we don't constantly retry for a minute every time the timer goes off
        //
        // After giving up, #onNetworkChanged retries when the connection returns
        if(isNoInternet(err) && ++this.#resolverFailCount <= FAIL_RETRIES) {
            if(this.#resolverFailCount === FAIL_RETRIES) console.error(err);

            // We need to stop updateGUI from running because otherwise it calls
            // addInficIfNeeded which we don't want on boot until we've given up
            return new Promise<void>(resolve => {
                const id = delayTask(7.5, () => {
                    this.#delayedFetches.delete(id);
                    this.#updateWeatherAsync().then(resolve);
                });
                this.#delayedFetches.set(id, resolve);
            });
        // Maybe this error happened because of failed fetch or going over fail count
        } else {
            if(this.#config?.getHideErrPopup() && !(err instanceof UnsupportedLocationError)) return;

            if(!this.#indicator) this.#indicator = this.#createIndicator();
            if(this.#panelIcon) {
                this.#panelIcon.icon_size = THEME_DEFAULT_ICON_SIZE;
                this.#panelIcon.icon_name = "error-app-symbolic";
            }
            if(this.#panelLabel) this.#panelLabel.text = _g("Error!");
            if(this.#secondPanelLabel) this.#secondPanelLabel.visible = false;
            if(this.#sunTimeLabel) this.#sunTimeLabel.visible = false;
            if(this.#sunTimeIcon) this.#sunTimeIcon.visible = false;
            this.#addIndicIfNeeded();
        }
    }

    async #updateWeatherAsync() {
        const config = this.#config;
        if(this.#disabled || !config) return;
        if(!this.#provider) throw new Error("Provider was undefined!");
        let errStr : string | null = null;
        try {
            const weather = await this.#provider.fetchWeather();
            // Each enable creates its own config, even when settings are unchanged.
            if(config !== this.#config) return;
            this.#cachedWeather = weather;
            this.#awaitingNetwork = false;
        } catch(err) {
            if(config !== this.#config) return;
            // Showing the last weather would hide that the location isn't supported
            if(err instanceof UnsupportedLocationError) this.#cachedWeather = undefined;
            // Set before #handleErr so that its retries can overwrite this
            this.#awaitingNetwork = isNoInternet(err);
            if(isNoInternet(err)) {
                errStr = _g("No Internet");
            } else {
                console.error(err);

                if(err instanceof FriendlyError) errStr = err.transl(_g);
                else if(err instanceof Object) errStr = err.toString();
                else errStr = _g("Unknown Error");

                if(errStr.length > 25) errStr = errStr.substring(0, 25) + "...";
            }

            if(!this.#cachedWeather) {
                await this.#handleErr(err);
                if(config !== this.#config) return;
                if(this.#cachedWeather) errStr = null;
            }
        }
        if(this.#popup) this.#popup.setError(errStr);
        else console.error(`No popup to notify of error (${errStr})`);
        this.#updateGui();
    }

    #addIndicIfNeeded() {
        if (!this.#hasAddedIndicator) {
            this.#hasAddedIndicator = true;
            const pos = this.#config!.getPanelPosition();
            Main.panel.addToStatusArea(this.uuid, this.#indicator!, pos.priority, pos.box);
        }
    }

    #updateGui() {
        // A fetch may resolve after the extension was disabled, in which case
        // the actors and config are already gone.
        if(this.#disabled) return;
        const w = this.#cachedWeather;
        if(w) {
            const panelDetail = this.#config!.getPanelDetail();
            if(panelDetail !== null && this.#panelLabel) {
                const panelText = displayDetail(w, panelDetail, _g, this.#config!, true);
                this.#panelLabel.text = panelText;
            }

            const secondPanelDetail = this.#config!.getSecondaryPanelDetail();
            if(secondPanelDetail !== null && this.#secondPanelLabel) {
                const secondPanelText = displayDetail(w, secondPanelDetail, _g, this.#config!, true);
                this.#secondPanelLabel.visible = true;
                this.#secondPanelLabel.text = secondPanelText;
            }

            if(this.#panelIcon) {
                const config = this.#config!;
                const source = getPanelIconSource(
                    config.getPanelIconSource(),
                    config.getPanelIconThemeName(),
                    { packaged: config.getAlwaysPackagedIcons(), iconTheme: config.getIconThemeName() }
                );
                updatePanelWeatherIcon(this.#panelIcon, w.gIconName, this.metadata.path, {
                    ...source,
                    symbolic: config.getSymbolicIcons(),
                    scale: St.ThemeContext.get_for_stage(global.stage).scale_factor
                });
            }

            const showSunset = w.sunset < w.sunrise;
            const sunTime = showSunset ? w.sunset : w.sunrise;

            if(this.#sunTimeLabel) {
                this.#sunTimeLabel.visible = true;
                const useAbs = !this.#config!.getShowSunTimeAsCountdown();
                if(useAbs) this.#sunTimeLabel.text = displayTime(sunTime, this.#config!);
                else this.#sunTimeLabel.text = w.sunEventCountdown.display(this.#config!);
            }
            if(this.#sunTimeIcon) {
                this.#sunTimeIcon.visible = true;
                this.#sunTimeIcon.icon_name = `daytime-${showSunset ? "sunset" : "sunrise"}-symbolic`;
            }
        }

        this.#popup?.updateGui(w);
        this.#addIndicIfNeeded();
    }

}
