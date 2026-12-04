import type { CSSProperties } from "react";
import { HOST_IDS } from "shared-types";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import { HostCharacter } from "./HostCharacter";
import { HOSTS } from "./hosts";
import { setHostPreference, useHostPreference, type HostPreference } from "./hostPreference";
import { toast } from "../../fx/toast";
import "./HostPreferencePicker.css";

/**
 * Choix de l'animateur qui explique les règles : « Aléatoire » ou l'un des
 * animateurs. Enregistré dès le clic (pas de bouton Enregistrer) : c'est un
 * simple réglage du navigateur, cf. hostPreference.ts.
 */
export function HostPreferencePicker() {
    const preference = useHostPreference();

    const choose = (value: HostPreference) => {
        if (value === preference) return;
        setHostPreference(value);
        toast.success(value === "random" ? "Un animateur au hasard à chaque partie." : `${HOSTS[value].name} présentera tes parties.`);
    };

    return (
        <div className="hpGrid" role="radiogroup" aria-label="Animateur préféré">
            <button
                type="button"
                role="radio"
                aria-checked={preference === "random"}
                className={`hpCard${preference === "random" ? " selected" : ""}`}
                style={{ "--hp-color": "var(--primary, #5850e0)" } as CSSProperties}
                onClick={() => choose("random")}
            >
                <span className="hpArt hpRandom" aria-hidden>
                    <ShuffleRounded />
                </span>
                <strong>Aléatoire</strong>
                <span className="hpSub">un nouveau à chaque partie</span>
                {preference === "random" && <CheckCircleRounded className="hpCheck" aria-hidden />}
            </button>
            {HOST_IDS.map((id) => {
                const host = HOSTS[id];
                const selected = preference === id;
                return (
                    <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`hpCard${selected ? " selected" : ""}`}
                        style={{ "--hp-color": host.color } as CSSProperties}
                        onClick={() => choose(id)}
                    >
                        <span className="hpArt" aria-hidden>
                            <HostCharacter host={id} height={88} mood={selected ? "happy" : "neutral"} />
                        </span>
                        <strong>{host.name}</strong>
                        <span className="hpSub">{host.title}</span>
                        {selected && <CheckCircleRounded className="hpCheck" aria-hidden />}
                    </button>
                );
            })}
        </div>
    );
}
