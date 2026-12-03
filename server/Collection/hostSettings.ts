import mongoose from "../db";
import { HOST_IDS } from "../../shared-types/rules";

/**
 * Réglages des animateurs modifiés par un super admin (cf. HostSettings dans
 * shared-types/rules.ts). Un document par animateur modifié ; sans document,
 * le client garde les répliques de repliques.txt.
 */
const HostSettingsSchema = new mongoose.Schema({
    host_id: { type: String, enum: HOST_IDS, required: true, unique: true },
    voice: { type: Boolean, default: true },
    intro: [String],
    outro: [String],
    nicknames: [String],
});

export default mongoose.model("hostsettings", HostSettingsSchema);
