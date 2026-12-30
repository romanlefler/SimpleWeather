/*
    Copyright 2026 Roman Lefler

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
import St from "gi://St";
import { boxOrientation } from "../clutterutils.js";
import { detailName, Details, displayDetail } from "../details.js";
import { gettext as _g } from "../gettext.js";
import { displayTime } from "../lang.js";
import { theme } from "../theme.js";
import type { Weather } from "../weather.js";
import { createWeatherIcon } from "./icons.js";
import type { PopupLayout, PopupLayoutArgs } from "./layout.js";
import { addChildren, usePrimaryTextColor } from "./shared.js";

const HOUR_COUNT = 5;

interface HourView {
    time : St.Label;
    icon : St.Icon;
    temperature : St.Label;
}

interface DetailRow {
    box : St.BoxLayout;
    caption : St.Label;
    value : St.Label;
}

function createHourView(config : PopupLayoutArgs["config"]) {
    const actor = new St.BoxLayout({
        ...boxOrientation(Clutter.Orientation.VERTICAL),
        x_expand: true,
        style_class: "sw-compact-hour"
    });
    const time = new St.Label({
        x_align: Clutter.ActorAlign.CENTER,
        style_class: "sw-compact-hour-time"
    });
    const icon = new St.Icon({
        icon_name: "view-refresh-symbolic",
        x_align: Clutter.ActorAlign.CENTER,
        style_class: "sw-compact-hour-icon"
    });
    const temperature = new St.Label({
        x_align: Clutter.ActorAlign.CENTER,
        style_class: "sw-compact-hour-temp"
    });
    usePrimaryTextColor(config, temperature);
    addChildren(actor, time, icon, temperature);
    return { actor, view: { time, icon, temperature } };
}

function createDetailRow(config : PopupLayoutArgs["config"]) : DetailRow {
    const box = new St.BoxLayout({
        x_expand: true,
        style_class: "sw-compact-detail-row"
    });
    const caption = new St.Label({
        x_expand: true,
        style_class: "sw-compact-detail-caption"
    });
    theme(caption, "faded");
    const value = new St.Label({
        x_align: Clutter.ActorAlign.END,
        style_class: "sw-compact-detail-value"
    });
    usePrimaryTextColor(config, value);
    addChildren(box, caption, value);
    return { box, caption, value };
}

export class CompactLayout implements PopupLayout {
    readonly actor : St.BoxLayout;

    readonly #args : PopupLayoutArgs;
    readonly #hourRow : St.BoxLayout;
    readonly #hours : HourView[];
    readonly #detailBox : St.BoxLayout;
    readonly #details : DetailRow[];
    readonly #error : St.Label;

    constructor(args : PopupLayoutArgs) {
        this.#args = args;
        this.actor = new St.BoxLayout({
            ...boxOrientation(Clutter.Orientation.VERTICAL),
            x_expand: true,
            style_class: "sw-compact-layout"
        });

        this.#hourRow = new St.BoxLayout({
            x_expand: true,
            style_class: "sw-compact-hour-row"
        });
        (this.#hourRow.layout_manager as Clutter.BoxLayout).homogeneous = true;
        this.#hours = [];
        for(let i = 0; i < HOUR_COUNT; i++) {
            const hour = createHourView(args.config);
            this.#hourRow.add_child(hour.actor);
            this.#hours.push(hour.view);
        }
        this.actor.add_child(this.#hourRow);

        this.#detailBox = new St.BoxLayout({
            ...boxOrientation(Clutter.Orientation.VERTICAL),
            x_expand: true,
            style_class: "sw-compact-detail-box"
        });
        this.#details = Array.from({ length: Object.values(Details).length }, () => {
            const row = createDetailRow(args.config);
            this.#detailBox.add_child(row.box);
            return row;
        });
        this.actor.add_child(this.#detailBox);
        this.#setDetailCount(args.config.getCompactDetailsList().length);

        this.#error = new St.Label({
            visible: false,
            opacity: 160,
            x_expand: true,
            style_class: "sw-details-error"
        });
        this.#error.clutter_text.line_wrap = true;
        theme(this.#error, "faded");
        this.actor.add_child(this.#error);
    }

    setError(message : string | null) {
        this.#error.text = message ?? "";
        this.#error.visible = message !== null;
        this.#hourRow.visible = message === null;
        this.#detailBox.visible = message === null &&
            this.#args.config.getCompactDetailsList().length > 0;
    }

    updateGui(weather : Weather) {
        this.setError(null);
        const { config, metadata } = this.#args;

        this.#hours.forEach((view, index) => {
            const forecast = weather.hourForecast[index];
            if(!forecast) {
                view.time.text = "";
                view.icon.icon_name = "";
                view.temperature.text = "";
                return;
            }
            view.time.text = displayTime(forecast.date, config, true);
            view.icon.gicon = createWeatherIcon(
                metadata,
                forecast.gIconName,
                config,
                view.icon.get_theme_node().get_length("icon-size")
            );
            view.temperature.text = forecast.temp?.display(config) ?? "";
        });

        const details = config.getCompactDetailsList();
        this.#setDetailCount(details.length);
        details.forEach((rawDetail, index) => {
            const row = this.#details[index];
            const detail = rawDetail as Details;
            if(!Object.values(Details).includes(detail)) {
                row.caption.text = _g("Invalid");
                row.value.text = "";
                return;
            }
            row.caption.text = _g(detailName[detail] as string);
            row.value.text = displayDetail(weather, detail, _g, config, true);
        });
    }

    destroy() {
        this.actor.destroy();
    }

    #setDetailCount(count : number) {
        this.#detailBox.visible = count > 0;
        this.#details.forEach((row, index) => {
            row.box.visible = index < count;
        });
    }
}
