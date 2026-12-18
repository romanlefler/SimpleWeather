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
import Meta from "gi://Meta";
import St from "gi://St";

export function boxOrientation(orientation : Clutter.Orientation) : Partial<St.BoxLayout.ConstructorProps> {
    // St.BoxLayout gained orientation in GNOME 48; older shells need vertical.
    if("orientation" in St.BoxLayout.prototype) return { orientation };
    return { vertical: orientation === Clutter.Orientation.VERTICAL };
}

// Widget must have reactive and track_hover true.
export function setPointer(widget : Clutter.Actor) : void {
    if(widget.set_cursor_type) {
        widget.set_cursor_type(Clutter.CursorType.POINTER);
        return;
    }

    // GNOME 46–49 set the cursor on the display. GNOME 48 renamed POINTING_HAND.
    const display = global?.display as (Meta.Display & { set_cursor(cursor : Meta.Cursor) : void }) | undefined;
    if(!display?.set_cursor) return;
    const cursor = Meta.Cursor as typeof Meta.Cursor & {
        DEFAULT : Meta.Cursor;
        POINTER? : Meta.Cursor;
        POINTING_HAND : Meta.Cursor;
    };
    widget.connect("enter-event", () => {
        display.set_cursor(cursor.POINTER ?? cursor.POINTING_HAND);
    });
    widget.connect("leave-event", () => {
        display.set_cursor(cursor.DEFAULT);
    });
}
