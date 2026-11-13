import { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Radio,
  RadioGroup,
  FormControlLabel,
} from "@mui/material";
import { AuthContext } from "../../context/authentContext";
import makeRequest, { tryRequest } from "../../tools/requestScheme";

interface ThemeSummary {
  theme_id: number;
  title: string;
  questions: number[];
}

const SLOT_COUNT = 4;

/**
 * Éditeur de l'étape "Les Thèmes" du blueprint QPUC (round "4 à la suite") :
 * réservé à un quizz `FOUR_IN_A_ROW`, jamais la nav de création générale
 * (cf. shared-types/emission.ts, `Step.fourInARowStep`, et
 * FourInARowTimerGame côté serveur). Choisir un quizz déjà créé, ou en
 * fabriquer un nouveau ici même : 4 thèmes exactement, dont 1 marqué mystère.
 */
export function FourInARowStepEditor({
  step,
  quizzList,
  setStep,
  number,
  onQuizzCreated,
}: {
  step: { quizz: any };
  quizzList: any[];
  setStep: any;
  number: number;
  /** Prévient le parent (liste de quizz chargée une fois au montage) qu'un quizz vient d'être créé ici. */
  onQuizzCreated?: (quizz: any) => void;
}) {
  const auth = useContext(AuthContext);
  const existingQuizz = useMemo(
    () => (quizzList ?? []).filter((q) => q.mode === "FOUR_IN_A_ROW"),
    [quizzList]
  );

  const [creating, setCreating] = useState(false);
  const [availableThemes, setAvailableThemes] = useState<ThemeSummary[]>([]);
  const [title, setTitle] = useState("");
  const [slotThemeIds, setSlotThemeIds] = useState<(number | "")[]>(["", "", "", ""]);
  const [mysterySlot, setMysterySlot] = useState(3);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!creating) return;
    let cancelled = false;
    tryRequest<ThemeSummary[]>("/theme/available-themes", "GET", {}, []).then((themes) => {
      if (!cancelled) setAvailableThemes((themes ?? []).filter((t) => (t.questions?.length ?? 0) > 0));
    });
    return () => { cancelled = true; };
  }, [creating]);

  const usedElsewhere = (slotIndex: number) =>
    new Set(slotThemeIds.filter((_, i) => i !== slotIndex).filter((id) => id !== ""));

  const canCreate =
    title.trim().length > 0 && slotThemeIds.every((id) => id !== "") &&
    new Set(slotThemeIds).size === SLOT_COUNT;

  const createQuizz = async () => {
    setError("");
    if (!canCreate) return;
    const themes = slotThemeIds.map((id) => {
      const theme = availableThemes.find((t) => t.theme_id === id);
      return { theme_id: theme!.theme_id, title: theme!.title, questions: theme!.questions };
    });
    try {
      const data = {
        mode: "FOUR_IN_A_ROW",
        creator: auth?.user?.id,
        title: title.trim(),
        private: true,
        tags: [],
        themes,
        mysteryThemeId: themes[mysterySlot].theme_id,
        turnDurationMs: 90000,
        hostModeEnabled: false,
        forcedType: "ALL",
      };
      const retour = await makeRequest("/quizz/create", "POST", data);
      // `quizzList` (chez le parent) n'est chargée qu'une fois au montage :
      // sans ça, ce quizz tout juste créé resterait invisible du picker
      // (et du filtre `existingQuizz`) tant que la page n'est pas rechargée.
      onQuizzCreated?.({
        quizz_id: retour.quizz_id,
        creator: retour.creator,
        mode: "FOUR_IN_A_ROW",
        title: data.title,
        private: data.private,
        hostModeEnabled: data.hostModeEnabled,
      });
      setStep(number, "quizz", retour.quizz_id);
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "La création a échoué.");
    }
  };

  if (creating) {
    return (
      <div className="stepFormEditorStack">
        <TextField
          label="Nom du quizz « 4 à la suite »"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
        />
        <p className="filler">
          Choisissez 4 thèmes puis marquez lequel est le thème mystère (masqué aux joueurs tant qu'il n'est pas choisi).
        </p>
        <RadioGroup
          value={mysterySlot}
          onChange={(e) => setMysterySlot(Number(e.target.value))}
        >
          {Array.from({ length: SLOT_COUNT }, (_, slotIndex) => (
            <div className="stepFormCountsRow" key={slotIndex}>
              <FormControl fullWidth>
                <InputLabel>Thème {slotIndex + 1}</InputLabel>
                <Select
                  value={slotThemeIds[slotIndex]}
                  label={`Thème ${slotIndex + 1}`}
                  onChange={(e) => {
                    const next = [...slotThemeIds];
                    next[slotIndex] = e.target.value as number;
                    setSlotThemeIds(next);
                  }}
                >
                  {availableThemes
                    .filter((t) => !usedElsewhere(slotIndex).has(t.theme_id))
                    .map((t) => (
                      <MenuItem key={t.theme_id} value={t.theme_id}>{t.title}</MenuItem>
                    ))}
                </Select>
              </FormControl>
              <FormControlLabel value={slotIndex} control={<Radio />} label="Mystère" />
            </div>
          ))}
        </RadioGroup>
        {error && <p className="filler">{error}</p>}
        <div className="stepFormDeleteRow">
          <Button className="Button" onClick={() => setCreating(false)}>Annuler</Button>
          <Button className="Button" disabled={!canCreate} onClick={createQuizz}>
            Créer ce quizz « 4 à la suite »
          </Button>
        </div>
      </div>
    );
  }

  return (
    <FormControl fullWidth>
      <InputLabel>Choisir un quizz « 4 à la suite »</InputLabel>
      <Select
        value={step.quizz}
        label="Choisir un quizz « 4 à la suite »"
        onChange={(e) => setStep(number, "quizz", e.target.value)}
      >
        {existingQuizz.map((q) => (
          <MenuItem key={q.quizz_id} value={q.quizz_id}>{q.title}</MenuItem>
        ))}
      </Select>
      {existingQuizz.length === 0 && (
        <p className="filler">Aucun quizz « 4 à la suite » disponible pour l'instant.</p>
      )}
      <div className="stepFormDeleteRow">
        <Button className="Button" onClick={() => setCreating(true)}>
          Créer un nouveau quizz « 4 à la suite »
        </Button>
      </div>
    </FormControl>
  );
}
