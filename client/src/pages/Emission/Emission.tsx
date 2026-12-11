import { Button, MenuItem, Select, Slider, Switch, TextField } from "@mui/material";
import Add from "@mui/icons-material/Add";
import { useNavigate, useLocation } from "react-router-dom";
import { useContext, useEffect, useMemo, useState, useRef } from "react";
import { AuthContext } from "../../context/authentContext";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { StepForm } from "../../component/StepForm/StepForm";
import makeRequest from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import PublicationBlockedNotice from "../../component/PublicationStatus/PublicationBlockedNotice";
import "../CommonCss.css";
import "./emission.css";
import {Step} from "../../tools/type/Step"
import { EMISSION_BLUEPRINTS, recalcStepCounts } from "shared-types";
import { clearEmissionDraft, currentHistoryIdx, pickCreatedQuizz, readEmissionDraft, saveEmissionDraft } from "./emissionDraft";
import { isQuizzCompatible } from "../../component/StepForm/stepQuizz";
import DuplicateButton from "../../component/DuplicateButton/DuplicateButton";
import { CreationCard, CreationPage, OtherActionsCard, SaveCard } from "../../component/CreationLayout/CreationLayout";
import SaveRounded from "@mui/icons-material/SaveRounded";

import { ROUTES, isEditPath } from "../../routes";
const DEFAULT_STEP: Step = {
  name: "",
  mode: "GRID",
  quizz: "",
  inputCount: 10,
  outputCount: 4,
  resetPoint: false,
  last: false,
  played: false,
};

// Pas de réglage dans l'UI pour choisir une autre taille : toujours des duos
// (cf. StepForm.tsx et Thread.startTeamFormation côté serveur).
const TEAM_SIZE = 2;

/**
 * Résout l'émission existante (état de navigation, ou repli par id via
 * l'URL — ouverture directe/nouvel onglet) avant de monter le vrai
 * formulaire : celui-ci peut alors dériver tous ses champs de
 * `existingEmission` sans se soucier de son arrivée asynchrone.
 */
export function EmissionCreation() {
  const location = useLocation();
  const isModifying = isEditPath(location.pathname);
  const { entity: existingEmission, loading, ready } = useEntityByIdResolver({
    isModifying,
    entityKey: "emission",
    idParamName: "emission_id",
    byIdsUrl: (id) => `/emission/by-ids?ids=${id}`,
    createRoute: ROUTES.emissionNew,
  });

  if (!ready) {
    return (
      <div className="emissionCreationPage">
        <div className="emissionCreationContent">
          <h1>{loading ? "Chargement de l'émission…" : "Cette émission n'existe pas ou n'est pas accessible."}</h1>
        </div>
      </div>
    );
  }

  return <EmissionCreationForm existingEmission={existingEmission} isModifying={isModifying} />;
}

function EmissionCreationForm({ existingEmission, isModifying }: { existingEmission: any; isModifying: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useContext(AuthContext);
  // Retour d'une page de quizz : on reprend l'émission là où on l'avait laissée.
  const [draft] = useState(() => readEmissionDraft(location.pathname));
  const restored = draft?.state;

  const [emission] = useState(
    existingEmission || {
      title: "",
      questions: [],
      tags: [],
    }
  );
  const [title, setTitle] = useState(restored?.title ?? (emission?.title || ""));

  // Pas de contrôle "Privé" avant Phase 3 (ROADMAP.md) : une émission créée
  // ou modifiée via ce formulaire restait donc toujours privée, quoi qu'on
  // fasse — `private` n'était même pas envoyé à la création.
  const [isPrivate, setPrivate] = useState<boolean>(restored?.isPrivate ?? existingEmission?.private ?? true);
  const [blockedCount, setBlockedCount] = useState(0);
  useEffect(() => {
    if (isPrivate || !emission?.emission_id) {
      setBlockedCount(0);
      return;
    }
    let cancelled = false;
    makeRequest(`/emission/${emission.emission_id}/publication-status`)
      .then((status) => { if (!cancelled) setBlockedCount(status.blockedCount ?? 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isPrivate, emission?.emission_id]);

  // Options générales : décidées une fois pour toute l'émission, avant de
  // décrire son déroulé épreuve par épreuve.
  const [numberOfPlayers, setNumberOfPlayers] = useState(restored?.numberOfPlayers ?? emission?.options?.numberOfPlayers ?? 4);
  const [teams, setTeams] = useState(restored?.teams ?? emission?.options?.teams ?? false);
  const [playerThemeEnabled, setPlayerThemeEnabled] = useState(restored?.playerThemeEnabled ?? emission?.options?.playerThemeEnabled ?? false);
  const [hostModeEnabled, setHostModeEnabled] = useState(restored?.hostModeEnabled ?? emission?.options?.hostModeEnabled ?? false);

  const [quizzList, setQuizzList] = useState<any[]>([]);
  const [steps, setSteps] = useState<Step[]>(
    restored?.steps ?? (emission?.steps?.length ? emission.steps : [DEFAULT_STEP])
  );

  // Un blueprint ne fait que préremplir title/options/steps une fois choisi :
  // le résultat reste une émission normale, librement éditable ensuite (pas
  // de mode figé, cf. ROADMAP.md, backlog "Blueprints d'émission"). Réservé
  // à la création : appliquer un blueprint sur une émission déjà construite
  // écraserait silencieusement le travail en cours.
  const [blueprintId, setBlueprintId] = useState(restored?.blueprintId ?? "");
  // Les étapes venues d'un blueprint restent modifiables (quizz, réglages,
  // compteurs), mais leur nom et leur mode identifient l'épreuve : ils ne se
  // changent pas. On ne verrouille que les N premières étapes actuelles (N =
  // celles posées par le blueprint) : une étape ajoutée ensuite via "Ajouter
  // une étape" reste, elle, librement éditable.
  const [blueprintLockedCount, setBlueprintLockedCount] = useState(restored?.blueprintLockedCount ?? 0);
  const applyBlueprint = (id: string) => {
    setBlueprintId(id);
    const blueprint = EMISSION_BLUEPRINTS.find((b) => b.id === id);
    if (!blueprint) return;
    if (!title.trim()) setTitle(blueprint.label);
    setNumberOfPlayers(blueprint.numberOfPlayers);
    setTeams(blueprint.options.teams);
    setPlayerThemeEnabled(blueprint.options.playerThemeEnabled);
    setHostModeEnabled(blueprint.options.hostModeEnabled);
    setSteps(recalcStepCounts(blueprint.steps, blueprint.numberOfPlayers));
    setBlueprintLockedCount(blueprint.steps.length);
  };

  // Des équipes existent à l'entrée d'une étape si une étape TEAM_FORMATION a
  // tourné plus tôt dans le déroulé et qu'aucun "dissoudre les équipes" ne
  // s'est déclenché depuis (cf. Thread.finalizeStep côté serveur, qui suit
  // exactement la même logique pour savoir quand basculer en jeu par équipe).
  const teamsActiveByStep = useMemo(() => {
    const result: boolean[] = [];
    let active = false;
    steps.forEach((s, i) => {
      result[i] = active;
      if (s.mode === "TEAM_FORMATION") active = true;
      if (s.dissolveTeamsAfter) active = false;
    });
    return result;
  }, [steps]);
  const fetched = useRef(false);

  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;

    const fetchData = async () => {
      if (auth?.user?.id) {
        try {
          const res = await makeRequest(
            `/quizz/available-quizz?id=${auth.user.id}`
          );
          setQuizzList(res);
          // Le quizz créé pendant l'absence est choisi dans l'étape d'où l'on était parti.
          const created = draft ? pickCreatedQuizz<{ quizz_id: number; mode: string; creator?: unknown; title: string }>(res ?? [], draft, Number(auth.user.id)) : null;
          const target = draft ? draft.state.steps[draft.stepIndex] : undefined;
          if (draft && created && target && !isQuizzCompatible(created, target, draft.state.hostModeEnabled)) {
            toast.warning(`Quizz « ${created.title} » créé, mais il ne convient pas à l'étape ${draft.stepIndex + 1} : il n'a pas été choisi.`);
          } else if (draft && created) {
            setSteps((prev) => prev.map((s, i) => (i === draft.stepIndex ? { ...s, quizz: created.quizz_id } : s)));
            toast.success(`Quizz « ${created.title} » choisi pour l'étape ${draft.stepIndex + 1}`);
          }
        } catch (error) {
          console.error("Erreur lors du fetch :", error);
        }
      }
    };

    fetchData();
  }, [auth?.user?.id, draft]);

  // L'entrée de la 1ère étape n'a pas de raison d'être différente du nombre
  // de joueurs attendus pour l'émission : dérivée, jamais saisie à la main
  // (cf. StepForm.tsx, champ "Entrées" désormais toujours disabled).
  useEffect(() => {
    setSteps((prev) => (prev.length === 0 ? prev : recalcStepCounts(prev, numberOfPlayers)));
  }, [numberOfPlayers]);

  const validateEmission = () => {
    if (!title.trim()) {
      toast.warning("Il faut un nom pour l'Émission !");
      return false;
    }
    if (playerThemeEnabled && !steps.some((s) => s.dynamicThemeStep && (s.mode === "GRID" || s.mode === "TIMER"))) {
      toast.warning("L'option « thème associé au joueur » nécessite au moins une étape Grid ou Timer réglée en « étape dynamique ».");
      return false;
    }
    // Une émission sauvée avec une étape Grid sans quizz partait en partie
    // puis restait bloquée sur « La grille se prépare » (le serveur la refuse
    // aussi dès le lobby, cf. Thread.preflightError).
    const missingQuizz = steps.findIndex((s) =>
      ["LIST", "GRID", "PICKANDBAN", "TIMER", "DUEL"].includes(s.mode)
      && !s.dynamicThemeStep
      && (s.quizz === "" || s.quizz === null || s.quizz === undefined)
    );
    if (missingQuizz !== -1) {
      const s = steps[missingQuizz];
      toast.warning(`L'épreuve ${missingQuizz + 1}${s.name ? ` « ${s.name} »` : ""} n'a pas de quizz : choisis-en un.`);
      return false;
    }
    const needsHost = steps.some((s) => {
      if (s.mode !== "TIMER") return false;
      const quizz = quizzList.find((q) => String(q.quizz_id) === String(s.quizz));
      return Boolean(quizz?.hostModeEnabled);
    });
    if (needsHost && !hostModeEnabled) {
      toast.warning("Une épreuve Timer « avec un présentateur » nécessite l'option « avec un présentateur » sur l'émission.");
      return false;
    }
    return true;
  };

  const deleteEmission = async () => {
    const confirmation = await confirmDialog({
      title: "Supprimer cette émission ?",
      message: "Cette action est définitive.",
      danger: true,
    });
    if (confirmation) {
      try {
        const response = await makeRequest("/emission", "DELETE", {
          emission_id: emission.emission_id,
        });
        if (response.success) {
          toast.success("Émission supprimée");
          navigate(-1);
        } else {
          toast.error("Erreur lors de la suppression");
        }
      } catch (err) {
        // makeRequest lève sur toute réponse non-2xx : sans ce catch, le clic
        // ne faisait rigoureusement rien de visible pour l'utilisateur.
        toast.error(errorMessage(err, "Erreur réseau"));
      }
    }
  };

  const endTask = (message: string, celebrate = false) => {
    toast.success(message, { celebrate });
    navigate(-1);
  };

  useEffect(() => { if (draft) clearEmissionDraft(); }, [draft]);

  /** Part sur la page d'un quizz (création ou modification) en gardant l'émission en cours. */
  const leaveForQuizz = (stepIndex: number, target: string, quizzMode: string | null) => {
    saveEmissionDraft({
      path: location.pathname,
      savedAt: Date.now(),
      historyIdx: currentHistoryIdx(),
      stepIndex,
      quizzMode,
      maxQuizzIdBefore: quizzList.reduce((max, q) => Math.max(max, Number(q.quizz_id) || 0), 0),
      state: { title, isPrivate, numberOfPlayers, teams, playerThemeEnabled, hostModeEnabled, steps, blueprintId, blueprintLockedCount },
    });
    navigate(target);
  };

  const setStep = (index: number, field: keyof Step, value: any) => {
    const updatedSteps = [...steps];
    (updatedSteps[index] as any)[field] = value;
    setSteps(recalcStepCounts(updatedSteps, numberOfPlayers));
  };

  const sendData = async () => {
    if (!validateEmission()) return;

    const options = { numberOfPlayers, teams, playerThemeEnabled, hostModeEnabled };

    try {
      if (isModifying) {
        // La création postait toujours, même en modification : l'émission
        // existante n'était jamais mise à jour, une nouvelle était créée.
        const response = await makeRequest("/emission/update", "PUT", {
          emission_id: emission.emission_id,
          data: { title, steps, options, private: isPrivate },
        });
        if (response.success) {
          endTask("Émission mise à jour");
        } else {
          toast.error("Erreur lors de la mise à jour");
        }
      } else {
        // Postait sur /emission (404, "Cannot POST /emission") au lieu de
        // /emission/create : la création d'émission n'avait jamais marché.
        const response = await makeRequest("/emission/create", "POST", {
          title,
          steps,
          options,
          private: isPrivate,
        });
        if (response.success) {
          endTask("Émission créée !", true);
        } else {
          toast.error("Erreur lors de la création");
        }
      }
    } catch (err) {
      toast.error(errorMessage(err, "Erreur réseau"));
    }
  };

  if (!auth?.user) {
    return (
      <div className="emissionCreationPage">
        <div className="PleaseLogin">
          <h1>Veuillez-vous inscrire pour pouvoir créer une Émission</h1>
          <Button className="linkLogin" onClick={() => navigate(ROUTES.login)}>
            Page de connexion !
          </Button>
        </div>
      </div>
    );
  }

  let card = 0;
  return (
    <CreationPage help="emission"
      kicker="Bibliothèque · Émission"
      title={isModifying ? "Modifier l'émission" : "Créer une émission"}
      intro="Enchaînez plusieurs épreuves (quizz classique, Grid, Pick & Ban, Timer) au sein d'une même émission."
      side={
        <SaveCard>
          <Button className="Button" onClick={sendData} startIcon={<SaveRounded />}>
            {isModifying ? "Enregistrer l'émission" : "Créer l'émission"}
          </Button>
        </SaveCard>
      }
    >
      {!isModifying && (
        <CreationCard step={++card} title="Modèle">
          <Select
            className="emissionBlueprintSelect"
            value={blueprintId}
            displayEmpty
            fullWidth
            onChange={(e) => applyBlueprint(e.target.value)}
          >
            <MenuItem value="">Vierge (construire le déroulé étape par étape)</MenuItem>
            {EMISSION_BLUEPRINTS.map((b) => (
              <MenuItem key={b.id} value={b.id}>{b.label}</MenuItem>
            ))}
          </Select>
          {blueprintId && (
            <p className="emissionHint">
              {EMISSION_BLUEPRINTS.find((b) => b.id === blueprintId)?.description}
              {" "}Le nom et le mode de chaque épreuve du modèle sont fixés — il reste à choisir un quizz (et ses réglages) pour chacune.
            </p>
          )}
        </CreationCard>
      )}

      <CreationCard step={++card} title="Options générales">
        <TextField
          className="emissionTitleInput"
          label="Nom de l'émission"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
        />

        <div className="emissionOptionsGrid">
          <label>
            Nombre de joueurs : {numberOfPlayers}
            <Slider value={numberOfPlayers} min={2} max={20} step={1}
              onChange={(_, v) => setNumberOfPlayers(v as number)} />
          </label>

          <label className="emissionInlineLabel">
            Privé
            <Switch checked={isPrivate} onChange={() => setPrivate((p: boolean) => !p)} />
          </label>

          <label className="emissionInlineLabel">
            Jeu par équipes
            <Switch checked={teams} onChange={() => setTeams((t: boolean) => !t)} />
          </label>

          <label className="emissionInlineLabel">
            Thème associé à chaque joueur
            <Switch
              checked={playerThemeEnabled}
              onChange={() => setPlayerThemeEnabled((p: boolean) => !p)}
            />
          </label>

          <label className="emissionInlineLabel">
            Avec un présentateur
            <Switch
              checked={hostModeEnabled}
              onChange={() => setHostModeEnabled((p: boolean) => !p)}
            />
          </label>
        </div>
        <PublicationBlockedNotice key={blockedCount} blockedCount={blockedCount} entityLabel="émission" sendUrl={emission?.emission_id ? `/emission/${emission.emission_id}/request-publication` : undefined} />
        {playerThemeEnabled && (
          <p className="emissionHint">
            Activez « étape dynamique » sur chaque épreuve Grid ou Timer qui doit
            utiliser un thème par joueur (pas de quizz à choisir pour elle). Le MJ
            devra assigner un thème à chaque joueur, pour chacune de ces étapes,
            dans le salon avant de pouvoir lancer la partie. Les thèmes des
            joueurs éliminés alimentent alors les cases neutres du Grid.
          </p>
        )}
        {hostModeEnabled && (
          <p className="emissionHint">
            Le créateur du salon devient présentateur : il ne joue pas. Sur les
            épreuves Timer, il juge lui-même chaque réponse au lieu d'une
            validation automatique. À la fin de chaque épreuve, il peut aussi
            ajuster les scores (bonus/malus) avant de passer à la suivante.
          </p>
        )}
      </CreationCard>

      <CreationCard step={++card} title="Déroulé de l'émission">
        <div className="emissionStepsList">
          {steps.map((step, index) => (
            <StepForm
              key={index}
              step={step}
              quizz={quizzList}
              hostModeEnabled={hostModeEnabled}
              playerThemeEnabled={playerThemeEnabled}
              teamsActive={teamsActiveByStep[index]}
              locked={index < blueprintLockedCount}
              number={index}
              setStep={setStep}
              onLeaveForQuizz={(target, quizzMode) => leaveForQuizz(index, target, quizzMode)}
              onDelete={(i: number) => {
                if (steps.length > 1) {
                    const updatedSteps = steps.filter((_, idx) => idx !== i);
                    setSteps(recalcStepCounts(updatedSteps, numberOfPlayers));
                    setBlueprintLockedCount((c) => (i < c ? c - 1 : c));
                } else {
                    toast.warning("Il doit y avoir au moins une étape.");
                }
                }}
              isFirst={index === 0}
            />
          ))}
        </div>
        <div className="emissionAddStepRow">
            {
            steps.length < 5
            ?<Button
                className="Button"
                onClick={() => {
                    const prevStep = steps[steps.length - 1];
                    // outputCount est compté en équipes (pas en joueurs) dès
                    // que teamsActiveByStep est vrai pour cette étape (cf.
                    // recalcStepCounts) : un duo gagnant (outputCount === 1
                    // en mode équipe) représente encore 2 joueurs, donc il
                    // reste bien de quoi enchaîner une étape (typiquement un
                    // DUEL) — sans cette conversion, outputCount === 1
                    // était à tort traité comme "plus personne à départager".
                    const prevStepTeamsActive = teamsActiveByStep[steps.length - 1] ?? false;
                    const teamSize = prevStep.teamSize ?? TEAM_SIZE;
                    const remainingParticipants = prevStepTeamsActive
                        ? prevStep.outputCount * teamSize
                        : prevStep.outputCount;
                    if (remainingParticipants > 1){
                    const newStep = { ...DEFAULT_STEP, outputCount: Math.max(1, prevStep.outputCount - 1) };
                    setSteps(recalcStepCounts([...steps, newStep], numberOfPlayers));
                    } else {
                        toast.warning("Vous avez déjà une étape finale dans vos étapes.");
                    }
                }}
            >
            <Add /> Ajouter une étape
            </Button> :
            <span>limite du nombre d'étape atteinte</span>}
        </div>
      </CreationCard>

      {Boolean(emission?.emission_id) && (
        <OtherActionsCard text="Dupliquer crée une copie modifiable. La suppression est définitive.">
          <DuplicateButton source={emission} idKey="emission_id" createRoute={ROUTES.emissionNew} />
          <Button className="Button destructive" onClick={deleteEmission}>Supprimer l'émission</Button>
        </OtherActionsCard>
      )}
    </CreationPage>
  );
}
