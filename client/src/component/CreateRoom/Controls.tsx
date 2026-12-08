import RemoveRounded from "@mui/icons-material/RemoveRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import "./createRoom.css";

/** Compteur −/+ tactile (remplace les petits champs numériques). */
export function Stepper({ label, value, onChange, min = 1, max = 99, step = 1, hint }: {
    label: string;
    value: number;
    onChange: (v: number) => void;
    min?: number;
    max?: number;
    step?: number;
    hint?: string;
}) {
    const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
    return (
        <div className="crStepper">
            <span className="crStepperLabel">
                {label}
                {hint && <small>{hint}</small>}
            </span>
            <div className="crStepperControl">
                <button type="button" onClick={() => set(value - step)} disabled={value <= min} aria-label={`${label} : moins`}>
                    <RemoveRounded fontSize="small" />
                </button>
                <input
                    type="number"
                    value={value}
                    min={min}
                    max={max}
                    step={step}
                    aria-label={label}
                    onChange={(e) => onChange(Number(e.target.value))}
                    onBlur={() => set(value)}
                />
                <button type="button" onClick={() => set(value + step)} disabled={value >= max} aria-label={`${label} : plus`}>
                    <AddRounded fontSize="small" />
                </button>
            </div>
        </div>
    );
}

/** Choix exclusif en pastilles (remplace un Select à 2 options). */
export function Segmented<T extends string>({ value, onChange, options }: {
    value: T;
    onChange: (v: T) => void;
    options: { value: T; label: string }[];
}) {
    return (
        <div className="crSegmented" role="radiogroup">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={value === o.value}
                    className={value === o.value ? "active" : ""}
                    onClick={() => onChange(o.value)}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}
