import { send } from "../lib/http.js";
export default (req, res) => send(res, 200, { ok: true });
