import { useEffect, useState } from "react";
import { Button, TextField } from "@mui/material";
import type { ThemeAutoFillResponse } from "shared-types";
import TagFilterPicker from "../TagPicker/TagFilterPicker";
import makeRequest from "../../tools/requestScheme";
import "./AutoFill.css";

/**
 * Remplissage automatique d'un éditeur par thèmes : choisit des thèmes
 * existants (les siens + publics), jamais créés à la volée, filtrés sur les
 * tags de thème et le minimum de questions de l'éditeur (POST /theme/auto-fill).
 */
export default function ThemeAutoFillPanel({
    minQuestions,
    excludedIds,
    defaultCount,
    onFilled,
}: {
    minQuestions: number;
    excludedIds: number[];
    defaultCount?: number;
    onFilled: (themes: ThemeAutoFillResponse["themes"]) => void;
}) {
    const [count, setCount] = useState(defaultCount ?? 4);
    const [edited, setEdited] = useState(false);
    useEffect(() => {
        if (!edited && defaultCount !== undefined) setCount(defaultCount);
    }, [defaultCount, edited]);
    const [tags, setTags] = useState<{ requiredTagNames: string[]; excludedTagNames: string[] }>({ requiredTagNames: [], excludedTagNames: [] });
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    const fill = async () => {
        setLoading(true);
        setMessage("");
        try {
            const res: ThemeAutoFillResponse = await makeRequest("/theme/auto-fill", "POST", {
                count,
                wantedTags: tags.requiredTagNames,
                excludedTags: tags.excludedTagNames,
                minQuestions,
                excludedIds,
            });
            onFilled(res.themes ?? []);
            if (res.missing > 0) setMessage(`${res.missing} thème(s) manquant(s) avec ces critères.`);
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
                    label="Thèmes à ajouter"
                    type="number"
                    size="small"
                    value={count}
                    onChange={(e) => {
                        setEdited(true);
                        setCount(Math.max(1, Number(e.target.value)));
                    }}
                />
                <Button className="Button" disabled={loading} onClick={fill}>Remplir automatiquement</Button>
            </div>
            <TagFilterPicker endpoint="/theme-tag" defaultAllChecked={false} onChange={setTags} />
            {message && <p className="autoFillMessage">{message}</p>}
        </div>
    );
}
