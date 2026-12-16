// One file per area, so parallel work on different areas never edits the same file.
// A new area: add its JSON file in both ar/ and en/, then import it here and in the other index.ts.
import common from "./common.json";
import marketing from "./marketing.json";
import admin from "./admin.json";
import staff from "./staff.json";
import clinic from "./clinic.json";
import auth from "./auth.json";
import errors from "./errors.json";
import members from "./members.json";
import languages from "./languages.json";
import site from "./site.json";
import booking from "./booking.json";
import reception from "./reception.json";
import notifications from "./notifications.json";
import cash from "./cash.json";

const messages = { common, marketing, admin, staff, clinic, auth, errors, members, languages, site, booking, reception, notifications, cash };

export default messages;
