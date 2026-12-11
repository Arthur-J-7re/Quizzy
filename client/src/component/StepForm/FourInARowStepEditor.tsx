import { useContext, useEffect, useMemo, useState } from "react";
import NewThemeButton from "../CreateTheme/QuickThemePanel";
import {
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Radio,
  FormControlLabel,
} from "@mui/material";
import { AuthContext } from "../../context/authentContext";
import makeRequest, { tryRequest } from "../../tools/requestScheme";
import SelectedThemesArea from "../AutoFill/SelectedThemesArea";
import ThemeAutoFillPanel from "../AutoFill/ThemeAutoFillPanel";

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
  // Thèmes dans l'ordre de passage ; le mystère est repéré par son id, il suit son thème quand on réordonne.
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [mysteryId, setMysteryId] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!creating) return;
    let cancelled = false;
    tryRequest<ThemeSummary[]>("/theme/available-themes", "GET", {}, []).then((themes) => {
      if (!cancelled) setAvailableThemes((themes ?? []).filter((t) => (t.questions?.length ?? 0) > 0));
    });
    return () => { cancelled = true; };
  }, [creating]);

  const selectedThemes = selectedIds
    .map((id) => availableThemes.find((t) => t.theme_id === id))
    .filter((t): t is ThemeSummary => Boolean(t));
  const visibleThemes = availableThemes.filter((t) => !selectedIds.includes(t.theme_id));

  // Par défaut, le 4e thème est le mystère (tant que le créateur n'en coche pas un autre).
  const effectiveMysteryId = mysteryId !== null && selectedIds.includes(mysteryId) ? mysteryId : selectedIds[SLOT_COUNT - 1] ?? null;

  const canCreate = title.trim().length > 0 && selectedIds.length === SLOT_COUNT && effectiveMysteryId !== null;

  const createQuizz = async () => {
    setError("");
    if (!canCreate) return;
    const themes = selectedThemes.map((t) => ({ theme_id: t.theme_id, title: t.title, questions: t.questions }));
    try {
      const data = {
        mode: "FOUR_IN_A_ROW",
        creator: auth?.user?.id,
        title: title.trim(),
        private: true,
        tags: [],
        themes,
        mysteryThemeId: effectiveMysteryId,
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
        {selectedIds.length < SLOT_COUNT && (
          <NewThemeButton minQuestions={1} targetLabel="à l'étape" onCreated={(t) => {
            setAvailableThemes((prev) => [...prev, t as unknown as ThemeSummary]);
            setSelectedIds((prev) => (prev.length < SLOT_COUNT ? [...prev, t.theme_id] : prev));
          }} />
        )}
        {selectedIds.length < SLOT_COUNT && (
          <div className="tagSpanDispencer">
            {visibleThemes.map((t) => (
              <span
                key={t.theme_id}
                className="tag"
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedIds((prev) => (prev.length < SLOT_COUNT ? [...prev, t.theme_id] : prev))}
              >
                {t.title}
              </span>
            ))}
          </div>
        )}
        {selectedIds.length < SLOT_COUNT && (
          <ThemeAutoFillPanel
            minQuestions={1}
            defaultCount={SLOT_COUNT - selectedIds.length}
            excludedIds={selectedIds}
            onFilled={(themes) => {
              setAvailableThemes((prev) => [...prev, ...themes.filter((t) => !prev.some((p) => p.theme_id === t.theme_id))]);
              setSelectedIds((prev) => [...prev, ...themes.map((t) => t.theme_id)].slice(0, SLOT_COUNT));
            }}
          />
        )}
        <SelectedThemesArea
          themes={selectedThemes}
          onChange={(next) => setSelectedIds(next.map((t) => t.theme_id))}
          renderExtra={(theme) => (
            <FormControlLabel
              control={<Radio checked={effectiveMysteryId === theme.theme_id} onChange={() => setMysteryId(theme.theme_id)} />}
              label="Thème mystère"
            />
          )}
        />
        {error && <p className="filler">{error}</p>}
        <div className="stepFormDeleteRow">
          <Button className="Button outline" onClick={() => setCreating(false)}>Annuler</Button>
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
        <Button className="Button outline" onClick={() => setCreating(true)}>
          Créer un nouveau quizz « 4 à la suite »
        </Button>
      </div>
    </FormControl>
  );
}
