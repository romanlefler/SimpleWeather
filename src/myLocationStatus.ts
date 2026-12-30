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

// Kept apart from myLocation.ts so Preferences can use it without loading Geoclue

/**
 * How the last My Location lookup went, stored by the extension in the
 * my-loc-status setting so Preferences can warn when a provider doesn't work.
 */
export enum MyLocationStatus {
    Unknown = "",
    Checking = "checking",
    Ok = "ok",
    NoInternet = "no-internet",
    /** Location services are off or permission wasn't granted. */
    Unavailable = "unavailable",
    /** Geoclue didn't find a location in time. */
    Timeout = "timeout",
    Error = "error"
}
