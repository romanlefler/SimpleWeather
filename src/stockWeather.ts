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
import * as Main from "resource:///org/gnome/shell/ui/main.js";

let removed : { item : Clutter.Actor, parent : Clutter.Actor, index : number } | undefined;

/**
 * Removes GNOME's built-in weather section from the date menu.
 * Removing rather than hiding is needed since GNOME resets its visibility.
 */
export function hideStockWeather() : void {
    if(removed) return;
    // Private field, so it may not exist in every GNOME version
    const item = (Main.panel.statusArea.dateMenu as any)?._weatherItem as Clutter.Actor | undefined;
    const parent = item?.get_parent();
    if(!item || !parent) return;

    const index = parent.get_children().indexOf(item);
    parent.remove_child(item);
    removed = { item, parent, index };
}

export function restoreStockWeather() : void {
    if(!removed) return;
    const { item, parent, index } = removed;
    removed = undefined;
    parent.insert_child_at_index(item, index);
}
