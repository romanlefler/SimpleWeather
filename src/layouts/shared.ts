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
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import type { Config } from "../config.js";

export function addChildren(parent : Clutter.Actor, ...children : Clutter.Actor[]) {
    children.forEach(child => parent.add_child(child));
}

export function getTextColor() : `rgba(${number}, ${number}, ${number}, ${number})` {
    const color = Main.panel.get_theme_node().get_foreground_color();
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${color.alpha / 255})`;
}

export function usePrimaryTextColor(config : Config, label : St.Label) {
    if(config.getTheme() !== "") return;
    label.style = `color: ${getTextColor()}`;
}
