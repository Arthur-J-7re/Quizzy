import { useEffect, useState } from "react";
import { Button, FormControl, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { AUTO_FILL_MIN, type AutoFillLevel, type AutoFillProfile, type AutoFillResponse, type ForcedQuestionType } from "shared-types";
import TagFilterPicker from "../TagPicker/TagFilterPicker";
import makeRequest from "../../tools/requestScheme";
import "./AutoFill.css";

const LEVELS: { value: AutoFillLevel; label: string }[] = [
    { value: "all", label: "Tous niveaux" },
    { value: "easy", label: "Facile (1-3)" },
    { value: "medium", label: "Moyen (4-7)" },
    { value: "hard", label: "Difficile (8-10)" },
    { value: "mixed", label: "Mélangé" },
];

/**
 * Remplissage automatique d'un éditeur par questions : complète la sélection
 * (jamais ne la remplace) avec des questions tirées côté serveur selon les
 * règles du type de quizz (cf. shared-types/autoFill.ts, POST /question/auto-fill).
 */
export default function AutoFillPanel({
    profile,
    forcedType,
    current,
    defaultCount,
    excludedIds,
    onFilled,
}: {
    profile: AutoFillProfile;
    forcedType?: ForcedQuestionType;
    current: { ids: number[]; choice?: number; free?: number };
    defaultCount?: number;
    /** Questions à ne pas tirer, sans compter dans la sélection (ex. Grid : questions des thèmes). */
    excludedIds?: number[];
    onFilled: (questions: AutoFillResponse["questions"]) => void;
}) {
    const suggested = Math.max(defaultCount ?? AUTO_FILL_MIN[profile] ?? 10, current.ids.length);
    const [count, setCount] = useState(suggested);
    // Tant que le créateur n'a pas tapé de nombre, il suit la valeur suggérée
    // (ex. Grid : nombre de cases génériques, qui change avec les thèmes choisis).
    const [edited, setEdited] = useState(false);
    useEffect(() => {
        if (!edited) setCount(suggested);
    }, [suggested, edited]);
    const [level, setLevel] = useState<AutoFillLevel>("all");
    const [tags, setTags] = useState<{ requiredTagNames: string[]; excludedTagNames: string[] }>({ requiredTagNames: [], excludedTagNames: [] });
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    const fill = async () => {
        setLoading(true);
        setMessage("");
        try {
            const res: AutoFillResponse = await makeRequest("/question/auto-fill", "POST", {
                profile,
                count,
                wantedTags: tags.requiredTagNames,
                excludedTags: tags.excludedTagNames,
                level,
                forcedType,
                excludedIds: [...current.ids, ...(excludedIds ?? [])],
                currentCount: current.ids.length,
                currentChoice: current.choice,
                currentFree: current.free,
            });
            onFilled(res.questions ?? []);
            const unknown = res.unknownTags?.length ? ` Tag inconnu : ${res.unknownTags.join(", ")}.` : "";
            if (res.missing > 0) setMessage(`${res.missing} question(s) manquante(s) avec ces critères.${unknown}`);
            else if ((res.questions ?? []).length === 0) setMessage("La sélection atteint déjà ce nombre.");
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Le remplissage automatique a échoué.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="autoFillPanel">
            <h3>Remplissage automatique</h3>
            <div className="autoFillRow">
                <TextField
                    label="Nombre total visé"
                    type="number"
                    size="small"
                    value={count}
                    onChange={(e) => {
                        setEdited(true);
                        setCount(Math.max(1, Number(e.target.value)));
                    }}
                />
                {profile === "NINE_POINTS" ? (
                    <p className="autoFillHint">Niveaux imposés : facile → moyen → difficile.</p>
                ) : (
                    <FormControl size="small" className="autoFillLevel">
                        <InputLabel>Niveau</InputLabel>
                        <Select value={level} label="Niveau" onChange={(e) => setLevel(e.target.value as AutoFillLevel)}>
                            {LEVELS.map((l) => <MenuItem key={l.value} value={l.value}>{l.label}</MenuItem>)}
                        </Select>
                    </FormControl>
                )}
                <Button className="Button" disabled={loading} onClick={fill}>Remplir automatiquement</Button>
            </div>
            <TagFilterPicker defaultAllChecked={false} onChange={setTags} />
            {message && <p className="autoFillMessage">{message}</p>}
        </div>
    );
}
