import { useState } from "react";
import { Button, Checkbox, Collapse, FormControl, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import {
    AUTO_STEP_CONFIGURABLE,
    EMISSION_BLUEPRINTS,
    EMISSION_BLUEPRINT_LIMITS,
    autoStepKind,
    autoStepProblems,
    autoStepSettings,
    recalcStepCounts,
    stepPlayerCounts,
    type EmissionAutoFilter,
    type Step,
} from "shared-types";
import TagFilterPicker from "../TagPicker/TagFilterPicker";
import { AVAILABLE_MODES } from "../StepForm/StepForm";
import { getForcedQuestionTypeOptions } from "../../tools/props/Props";
import "../../pages/QuizzForm/TimerQuizzForm.css";

export interface AutoEmissionValue {
    steps: Step[];
    numberOfPlayers: number;
    filter: EmissionAutoFilter;
    hostModeEnabled: boolean;
}

const newStep = (index: number): Step => ({
    name: `Étape ${index + 1}`,
    mode: "LIST",
    quizz: "",
    inputCount: 0,
    outputCount: 1,
    resetPoint: false,
    last: false,
    played: false,
});

export const DEFAULT_AUTO_EMISSION: AutoEmissionValue = {
    steps: recalcStepCounts([newStep(0)], 4),
    numberOfPlayers: 4,
    filter: { wantedTags: [], excludedTags: [] },
    hostModeEnabled: false,
};

export function autoEmissionProblems(v: AutoEmissionValue): string[] {
    if (v.steps.length === 0) return ["Ajoutez au moins une étape."];
    const players = stepPlayerCounts(v.steps);
    return v.steps.flatMap((step, i) => autoStepProblems(step, players[i]));
}

/** Champ numérique : on écrit dans `field` de l'étape (champs auto… ou grid…). */
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
    return (
        <TextField size="small" type="number" label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    );
}

function StepDetails({ step, players, set }: { step: Step; players: number; set: (field: keyof Step, value: any) => void }) {
    const kind = autoStepKind(step);
    const s = autoStepSettings(step, players);
    return (
        <div className="autoEmissionDetails" style={{ display: "flex", flexWrap: "wrap", gap: 12, padding: "8px 0" }}>
            {(kind === "LIST" || kind === "DUEL") && (
                <NumberField label="Nombre de questions" value={s.count} onChange={(n) => set("autoCount", n)} />
            )}
            {kind === "LIST" && (
                <>
                    <FormControl size="small" sx={{ minWidth: 180 }}>
                        <InputLabel id="auto-step-forced-type">Type de question imposé</InputLabel>
                        <Select labelId="auto-step-forced-type" label="Type de question imposé" value={s.forcedType} onChange={(e) => set("autoForcedType", e.target.value)}>
                            {getForcedQuestionTypeOptions(true).map((o) => <MenuItem key={o.value} value={o.value}>{o.title}</MenuItem>)}
                        </Select>
                    </FormControl>
                    <NumberField label="Points par bonne réponse" value={s.correctPoints} onChange={(n) => set("autoCorrectPoints", n)} />
                    <NumberField label="Points par mauvaise réponse" value={s.wrongPoints} onChange={(n) => set("autoWrongPoints", n)} />
                </>
            )}
            {kind === "GRID" && (
                <>
                    <NumberField label="Largeur" value={s.width} onChange={(n) => set("gridWidth", n)} />
                    <NumberField label="Hauteur" value={s.height} onChange={(n) => set("gridHeight", n)} />
                    <NumberField label="Cases par thème" value={s.cellsPerTheme} onChange={(n) => set("gridCellsPerTheme", n)} />
                </>
            )}
            {kind === "GRID" && <span>{s.themeCount} thèmes (un par joueur), {s.neutralCount} case(s) neutre(s)</span>}
            {(kind === "PICKANDBAN" || kind === "TIMER") && (
                <NumberField label="Nombre de thèmes" value={s.themeCount} onChange={(n) => set("autoThemeCount", n)} />
            )}
            {(kind === "PICKANDBAN" || kind === "TIMER") && (
                <NumberField label="Questions par thème" value={s.questionsPerTheme} onChange={(n) => set("autoQuestionsPerTheme", n)} />
            )}
        </div>
    );
}

/**
 * Émission automatique (cf. shared-types/autoEmission.ts) : modèle ou suite
 * d'étapes libre, sans quizz à choisir ; le serveur génère tout au lancement.
 */
export default function AutoEmissionForm({ value, onChange }: { value: AutoEmissionValue; onChange: (v: AutoEmissionValue) => void }) {
    const [blueprintId, setBlueprintId] = useState("");
    const [openDetails, setOpenDetails] = useState<number | null>(null);
    const fromBlueprint = blueprintId !== "";
    const players = stepPlayerCounts(value.steps);

    const update = (steps: Step[], numberOfPlayers = value.numberOfPlayers) =>
        onChange({ ...value, numberOfPlayers, steps: recalcStepCounts(steps, numberOfPlayers) });
    const setStep = (index: number, field: keyof Step, fieldValue: any) =>
        update(value.steps.map((s, i) => (i === index ? { ...s, [field]: fieldValue } : s)));

    const chooseBlueprint = (id: string) => {
        setBlueprintId(id);
        setOpenDetails(null);
        const blueprint = EMISSION_BLUEPRINTS.find((b) => b.id === id);
        if (!blueprint) {
            onChange({ ...value, hostModeEnabled: false, numberOfPlayers: value.numberOfPlayers, steps: recalcStepCounts([newStep(0)], value.numberOfPlayers) });
            return;
        }
        onChange({
            ...value,
            hostModeEnabled: blueprint.options.hostModeEnabled,
            numberOfPlayers: blueprint.numberOfPlayers,
            steps: recalcStepCounts(blueprint.steps, blueprint.numberOfPlayers),
        });
    };

    return (
        <div className="createRoomModeExtraColumn">
            <FormControl fullWidth>
                <InputLabel id="auto-emission-blueprint-label" shrink>Modèle</InputLabel>
                <Select labelId="auto-emission-blueprint-label" label="Modèle" notched value={blueprintId} displayEmpty onChange={(e) => chooseBlueprint(e.target.value)}>
                    <MenuItem value="">Libre</MenuItem>
                    {EMISSION_BLUEPRINTS.map((b) => <MenuItem key={b.id} value={b.id}>{b.label}</MenuItem>)}
                </Select>
            </FormControl>
            <TextField
                type="number"
                label="Nombre de joueurs"
                value={value.numberOfPlayers}
                inputProps={{ min: EMISSION_BLUEPRINT_LIMITS.minPlayers, max: EMISSION_BLUEPRINT_LIMITS.maxPlayers }}
                onChange={(e) => {
                    const n = Math.min(EMISSION_BLUEPRINT_LIMITS.maxPlayers, Math.max(EMISSION_BLUEPRINT_LIMITS.minPlayers, Number(e.target.value)));
                    update(value.steps, n);
                }}
            />

            {value.steps.map((step, index) => {
                const kind = autoStepKind(step);
                const configurable = AUTO_STEP_CONFIGURABLE.includes(kind);
                const problems = autoStepProblems(step, players[index]);
                return (
                    <section key={index} className="timerSection">
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                            <TextField size="small" label="Nom" value={step.name} disabled={fromBlueprint} onChange={(e) => setStep(index, "name", e.target.value)} />
                            <FormControl size="small" sx={{ minWidth: 200 }}>
                                <InputLabel id={`auto-step-mode-${index}`}>Mode</InputLabel>
                                <Select labelId={`auto-step-mode-${index}`} label="Mode" value={step.mode} disabled={fromBlueprint} onChange={(e) => setStep(index, "mode", e.target.value)}>
                                    {AVAILABLE_MODES.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
                                </Select>
                            </FormControl>
                            <span>{step.inputCount} joueur(s) entrent</span>
                            {step.mode !== "TEAM_FORMATION" && (
                                <TextField
                                    size="small"
                                    type="number"
                                    label="Joueurs qualifiés"
                                    value={step.outputCount}
                                    onChange={(e) => setStep(index, "outputCount", Number(e.target.value))}
                                />
                            )}
                            <label>
                                Remise à zéro des points
                                <Checkbox checked={step.resetPoint} onChange={(e) => setStep(index, "resetPoint", e.target.checked)} />
                            </label>
                            {configurable && (
                                <Button className="Button ghost" onClick={() => setOpenDetails(openDetails === index ? null : index)}>
                                    {openDetails === index ? "Moins de détails" : "Plus de détails"}
                                </Button>
                            )}
                            {!fromBlueprint && value.steps.length > 1 && (
                                <Button className="Button destructive" onClick={() => update(value.steps.filter((_, i) => i !== index))}>Supprimer</Button>
                            )}
                        </div>
                        {configurable && (
                            <Collapse in={openDetails === index}>
                                <StepDetails step={step} players={players[index]} set={(field, v) => setStep(index, field, v)} />
                            </Collapse>
                        )}
                        {problems.length > 0 && (
                            <ul className="timerProblems">
                                {problems.map((p) => <li key={p}>{p}</li>)}
                            </ul>
                        )}
                    </section>
                );
            })}

            {!fromBlueprint && value.steps.length < EMISSION_BLUEPRINT_LIMITS.maxSteps && (
                <Button className="Button outline" onClick={() => update([...value.steps, newStep(value.steps.length)])}>Ajouter une étape</Button>
            )}

            <p className="createRoomHint">
                Questions publiques uniquement, jamais deux fois la même dans l'émission. Le filtre de tags vaut pour toutes les étapes.
            </p>
            <TagFilterPicker
                onChange={({ requiredTagNames, excludedTagNames }) =>
                    onChange({ ...value, filter: { wantedTags: requiredTagNames, excludedTags: excludedTagNames } })
                }
            />
        </div>
    );
}
