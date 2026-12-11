//import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './pages/CommonCss.css'
import './fx/fx.css'
import { installAudioUnlock } from './fx/sound'
import { GlobalShortcuts } from './fx/GlobalShortcuts'
import { ConfirmHost, Toaster } from './fx/Toaster'
import { Banner } from './component/Banner/Banner'
import { ThemeProvider, CssBaseline } from '@mui/material'
import { quizzyTheme } from './theme'
import { AuthProvider } from './context/authentContext.tsx'
import { AvatarAccountSync } from './component/Avatar/avatarAccount'
import { SocialSync } from './component/Friends/SocialSync'
import { BrowserRouter as Router, Routes, Route, useLocation, useParams, Navigate, type Params } from "react-router-dom";
import { ROUTES, isPlayPath } from "./routes";
import { lazy, Suspense, type ReactNode } from "react";
import { QuestionCreationForm } from './pages/QuestionForm/QuestionCreationForm.tsx'
import {Home} from './pages/Home/Home'
import {Login} from './pages/Login/Login.tsx'
import { Profil } from './pages/Profil/Profil.tsx'
import { MyQuestions } from './pages/Library/MyQuestions.tsx'
import { MyThemes } from './pages/Library/MyThemes.tsx'
import { MyQuizzes } from './pages/Library/MyQuizzes.tsx'
import { MyEmissions } from './pages/Library/MyEmissions.tsx'
import { AccountUpdate} from './pages/Profil/AccountUpdate.tsx';
import { QuizzCreation } from './pages/QuizzForm/QuizzCreation.tsx';
import { GridQuizzCreation } from './pages/QuizzForm/GridQuizzCreation.tsx';
import { PickBanQuizzCreation } from './pages/QuizzForm/PickBanQuizzCreation.tsx';
import { CinqEtagesQuizzCreation } from './pages/QuizzForm/CinqEtagesQuizzCreation.tsx';
import { ConqueteQuizzCreation } from './pages/QuizzForm/ConqueteQuizzCreation.tsx';
import { TimerQuizzCreation } from './pages/QuizzForm/TimerQuizzCreation.tsx';
import { JokerQuizzCreation } from './pages/QuizzForm/JokerQuizzCreation.tsx';
import { CoupParCoupQuizzCreation, FaceAFaceQuizzCreation, NinePointsQuizzCreation } from './pages/QuizzForm/ListFamilyQuizzCreation.tsx';
import { FourInARowQuizzCreation } from './pages/QuizzForm/FourInARowQuizzCreation.tsx';
import { ThemeCreation } from './pages/ThemeCreation/ThemeCreation.tsx';
import { EmissionCreation } from './pages/Emission/Emission.tsx';
import { QrShare } from './pages/QrShare/QrShare.tsx';
import { ErrorBoundary } from './component/ErrorBoundary/ErrorBoundary.tsx';
import { QuestionBacklog } from './pages/Admin/QuestionBacklog.tsx';
import { ChallengeBacklog } from './pages/Admin/ChallengeBacklog.tsx';
import { Dashboard } from './pages/Admin/Dashboard.tsx';
import { AdminUsers } from './pages/Admin/AdminUsers.tsx';
import { AdminGuard } from './pages/Admin/AdminGuard.tsx';
import { AdminHosts } from './pages/Admin/AdminHosts.tsx';
import { AdminCosmetics } from './pages/Admin/AdminCosmetics.tsx';
import { Achievements } from './pages/Profil/Achievements.tsx';

// Le jeu (plateaux, socket, framer-motion) est chargé à la demande : la page
// d'accueil et la bibliothèque n'embarquent pas tout le moteur d'animation.
const PlayRoutes = lazy(() => import('./PlayRoutes.tsx'));


/**
 * Les routes « créer » et « modifier » affichent le même composant : sans
 * clé, React gardait l'instance (et l'état du formulaire) en passant de l'une
 * à l'autre — la page de création restait pré-remplie avec l'objet modifié.
 * Une page = une instance neuve à chaque changement d'adresse.
 */
function KeyedRoutes({ children }: { children: ReactNode }) {
  const location = useLocation();
  // Sauf sous /jouer : y remonter le SocketProvider changerait de socket à
  // chaque navigation (l'hôte perdrait son salon). PlayRoutes remonte ses pages lui-même.
  const key = isPlayPath(location.pathname) ? ROUTES.play : location.pathname;
  // Le wrapper porte la clé (même remontage qu'avant) et l'animation d'entrée de page.
  return (
    <div key={key} className="fxPage">
      <Routes>{children}</Routes>
    </div>
  );
}

/** Une page de création/modification par mode de quizz (cf. ROUTES.quizzNew). */
const QUIZZ_PAGES: [string, () => JSX.Element][] = [
  ["LIST", QuizzCreation],
  ["GRID", GridQuizzCreation],
  ["PICKANDBAN", PickBanQuizzCreation],
  ["CINQETAGES", CinqEtagesQuizzCreation],
  ["CONQUETE", ConqueteQuizzCreation],
  ["TIMER", TimerQuizzCreation],
  ["JOKER", JokerQuizzCreation],
  ["NINE_POINTS", NinePointsQuizzCreation],
  ["FACE_A_FACE_LIST", FaceAFaceQuizzCreation],
  ["COUP_PAR_COUP", CoupParCoupQuizzCreation],
  ["FOUR_IN_A_ROW", FourInARowQuizzCreation],
];

/**
 * Anciennes URLs (liens partagés, QR codes imprimés, favoris) : redirigées
 * vers les nouvelles en gardant l'id et la query string.
 */
const LEGACY_REDIRECTS: [string, (p: Readonly<Params<string>>) => string][] = [
  ["/login", () => ROUTES.login],
  ["/modify-account", () => ROUTES.accountEdit],
  ["/qr-temp", () => ROUTES.qrShare],
  ["/my-questions", () => ROUTES.questions],
  ["/my-quizzes", () => ROUTES.quizzes],
  ["/my-themes", () => ROUTES.themes],
  ["/my-emissions", () => ROUTES.emissions],
  ["/create-a-question", () => ROUTES.questionNew],
  ["/modify-a-question", () => ROUTES.questions],
  ["/modify-a-question/:id", (p) => ROUTES.questionEdit(p.id!)],
  ...(["LIST", "GRID", "PICKANDBAN", "TIMER", "JOKER"].flatMap((mode) => {
    const old = mode === "LIST" ? "quizz" : `${mode === "PICKANDBAN" ? "pickban" : mode.toLowerCase()}-quizz`;
    return [
      [`/create-a-${old}`, () => ROUTES.quizzNew(mode)],
      [`/modify-a-${old}`, () => ROUTES.quizzes],
      [`/modify-a-${old}/:id`, (p: Readonly<Params<string>>) => ROUTES.quizzEdit(p.id!, mode)],
    ] as [string, (p: Readonly<Params<string>>) => string][];
  })),
  ["/create-a-theme", () => ROUTES.themeNew],
  ["/modify-a-theme", () => ROUTES.themes],
  ["/modify-a-theme/:id", (p) => ROUTES.themeEdit(p.id!)],
  ["/create-an-emission", () => ROUTES.emissionNew],
  ["/modify-an-emission", () => ROUTES.emissions],
  ["/modify-an-emission/:id", (p) => ROUTES.emissionEdit(p.id!)],
  ["/admin/dashboard", () => ROUTES.adminDashboard],
  ["/admin/backlog", () => ROUTES.adminModeration],
  ["/admin/users", () => ROUTES.adminTeam],
  ["/admin/hosts", () => ROUTES.adminHosts],
  ["/play", () => ROUTES.play],
  ["/play/test", () => ROUTES.roomCreate],
  ["/play/join", () => ROUTES.roomJoin],
  ["/play/room/:id", (p) => ROUTES.room(p.id!)],
  ["/play/show/:id", (p) => ROUTES.roomScreen(p.id!)],
];

function LegacyRedirect({ to }: { to: (p: Readonly<Params<string>>) => string }) {
  const params = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={to(params) + search + hash} replace />;
}

installAudioUnlock();

createRoot(document.getElementById('root')!).render(

  <ErrorBoundary>
  <ThemeProvider theme={quizzyTheme}>
  <CssBaseline enableColorScheme />
  <AuthProvider>
    <Router>
      <GlobalShortcuts />
      <Toaster />
      <AvatarAccountSync />
      <SocialSync />
      <ConfirmHost />
      <Banner />
      <KeyedRoutes>
        <Route path={ROUTES.home} element={<Home />} />
        <Route path={ROUTES.login} element={<Login />} />
        <Route path={ROUTES.profile} element={<Profil />} />
        <Route path={ROUTES.achievements} element={<Achievements />} />
        <Route path={ROUTES.accountEdit} element={<AccountUpdate/>}/>
        <Route path={ROUTES.qrShare} element={<QrShare/>}/>

        <Route path={ROUTES.questions} element={<MyQuestions />} />
        <Route path={ROUTES.questionNew} element={<QuestionCreationForm/>}/>
        <Route path="/questions/:question_id/modifier" element={<QuestionCreationForm/>}/>

        <Route path={ROUTES.quizzes} element={<MyQuizzes />} />
        {QUIZZ_PAGES.map(([mode, Page]) => [
          <Route key={`${mode}-new`} path={ROUTES.quizzNew(mode)} element={<Page/>}/>,
          <Route key={`${mode}-edit`} path={ROUTES.quizzEdit(":quizz_id", mode)} element={<Page/>}/>,
        ])}

        <Route path={ROUTES.themes} element={<MyThemes />} />
        <Route path={ROUTES.themeNew} element={<ThemeCreation/>}/>
        <Route path="/themes/:theme_id/modifier" element={<ThemeCreation/>}/>

        <Route path={ROUTES.emissions} element={<MyEmissions />} />
        <Route path={ROUTES.emissionNew} element={<EmissionCreation/>}/>
        <Route path="/emissions/:emission_id/modifier" element={<EmissionCreation/>}/>

        <Route path={ROUTES.adminDashboard} element={<AdminGuard superadmin><Dashboard/></AdminGuard>}/>
        <Route path={ROUTES.adminModeration} element={<AdminGuard><QuestionBacklog/></AdminGuard>}/>
        <Route path={ROUTES.adminChallenges} element={<AdminGuard><ChallengeBacklog/></AdminGuard>}/>
        <Route path={ROUTES.adminTeam} element={<AdminGuard superadmin><AdminUsers/></AdminGuard>}/>
        <Route path={ROUTES.adminHosts} element={<AdminGuard superadmin><AdminHosts/></AdminGuard>}/>
        <Route path={ROUTES.adminCosmetics} element={<AdminGuard superadmin><AdminCosmetics/></AdminGuard>}/>

        <Route path={`${ROUTES.play}/*`} element={<Suspense fallback={<div className="loading"><div className="spinner" /></div>}><PlayRoutes/></Suspense>}/>

        {LEGACY_REDIRECTS.map(([from, to]) => <Route key={from} path={from} element={<LegacyRedirect to={to} />} />)}
        {/* Adresse inconnue : retour à l'accueil plutôt qu'une page vide sous le header. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </KeyedRoutes>
    </Router>
  </AuthProvider>
  </ThemeProvider>
  </ErrorBoundary>
  ,
)
