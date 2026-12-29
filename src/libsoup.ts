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

import GLib from "gi://GLib";
import Soup from "gi://Soup";
import { SERVICE_DOWN_CODES, ServiceStatusError } from "./errors.js";

const genericUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const realUserAgent = "simple-weather@romanlefler.com";

export interface ServerResponse {
    readonly status : number;
    readonly is2xx : boolean;
    readonly body : any;
}

export class LibSoup {

    #genericSession? : Soup.Session;
    #realUserSession? : Soup.Session;

    constructor() {
        this.#genericSession = new Soup.Session({ user_agent: genericUserAgent });
        this.#realUserSession = new Soup.Session({ user_agent: realUserAgent });
    }

    free() {
        this.#genericSession?.abort();
        this.#genericSession = undefined;
        this.#realUserSession?.abort();
        this.#realUserSession = undefined;
    }

    async fetchJson(url : string, params : Record<string, string>,
        useTrackedAgent = false, headers? : Record<string, string>) : Promise<ServerResponse> {

        const sess = useTrackedAgent ? this.#realUserSession : this.#genericSession;
        if(!sess) throw new Error("Attempt to use LibSoup after freed.");

        const paramsEncoded = Soup.form_encode_hash(params);
        const msg = Soup.Message.new_from_encoded_form("GET", url, paramsEncoded);
        msg.request_headers.append("Accept", "application/json");
        if(headers) {
            for(const [ k, v ] of Object.entries(headers)) {
                msg.request_headers.append(k, v);
            }
        }

        return new Promise((resolve, reject) => {
            sess.send_and_read_async(
                msg,
                GLib.PRIORITY_DEFAULT,
                null,
                (_, result) => {
                    try {
                        let gBytes = sess.send_and_read_finish(result);

                        const byteArray = gBytes.get_data();
                        if(!byteArray) return reject(new Error("Failed to get byte stream from server response."));

                        const json = new TextDecoder().decode(byteArray);
                        if(!json) return reject(new Error("Server response was empty."));

                        const status = msg.statusCode;
                        const is2xx = Math.floor(status / 100) === 2;

                        let body : any;
                        try {
                            body = JSON.parse(json);
                        }
                        catch(e) {
                            if(e instanceof SyntaxError) {
                                // For the sake of informing the user we're gonna simplify
                                // all these codes to "the service is down"
                                if(SERVICE_DOWN_CODES.includes(status)) {
                                    return reject(new ServiceStatusError(status));
                                }

                                return reject(new SyntaxError(
                                    "Couldn't parse body JSON. " +
                                    `User-Agent: ${sess.userAgent}, Status: ${status}, Text: "${json}"`,
                                    { cause: e }
                                ));
                            }
                            else return reject(e);
                        }

                        resolve({ status, body, is2xx: is2xx });
                    } catch(err) {
                        reject(err);
                        return;
                    }
                }
            );
        });
    }

}
