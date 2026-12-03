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
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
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
import { TimerQuizzCreation } from './pages/QuizzForm/TimerQuizzCreation.tsx';
import { JokerQuizzCreation } from './pages/QuizzForm/JokerQuizzCreation.tsx';
import { ThemeCreation } from './pages/ThemeCreation/ThemeCreation.tsx';
import { EmissionCreation } from './pages/Emission/Emission.tsx';
import { QrShare } from './pages/QrShare/QrShare.tsx';
import { ErrorBoundary } from './component/ErrorBoundary/ErrorBoundary.tsx';
import { QuestionBacklog } from './pages/Admin/QuestionBacklog.tsx';
import { Dashboard } from './pages/Admin/Dashboard.tsx';
import { AdminUsers } from './pages/Admin/AdminUsers.tsx';
import { AdminGuard } from './pages/Admin/AdminGuard.tsx';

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
  // Sauf sous /play : y remonter le SocketProvider changerait de socket à
  // chaque navigation (l'hôte perdrait son salon). PlayRoutes remonte ses pages lui-même.
  const key = location.pathname.startsWith("/play/") ? "/play" : location.pathname;
  // Le wrapper porte la clé (même remontage qu'avant) et l'animation d'entrée de page.
  return (
    <div key={key} className="fxPage">
      <Routes>{children}</Routes>
    </div>
  );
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
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/profil" element={<Profil />} />
        <Route path="/my-questions" element={<MyQuestions />} />
        <Route path="/my-themes" element={<MyThemes />} />
        <Route path="/my-quizzes" element={<MyQuizzes />} />
        <Route path="/my-emissions" element={<MyEmissions />} />
        <Route path="/create-a-question" element={<QuestionCreationForm/>}/>
        <Route path="/modify-a-question" element={<QuestionCreationForm/>}/>
        <Route path="/modify-a-question/:question_id" element={<QuestionCreationForm/>}/>
        <Route path="/create-a-quizz" element={<QuizzCreation/>}/>
        <Route path="/modify-a-quizz" element={<QuizzCreation/>}/>
        <Route path="/modify-a-quizz/:quizz_id" element={<QuizzCreation/>}/>
        <Route path="/create-a-grid-quizz" element={<GridQuizzCreation/>}/>
        <Route path="/modify-a-grid-quizz" element={<GridQuizzCreation/>}/>
        <Route path="/modify-a-grid-quizz/:quizz_id" element={<GridQuizzCreation/>}/>
        <Route path="/create-a-pickban-quizz" element={<PickBanQuizzCreation/>}/>
        <Route path="/modify-a-pickban-quizz" element={<PickBanQuizzCreation/>}/>
        <Route path="/modify-a-pickban-quizz/:quizz_id" element={<PickBanQuizzCreation/>}/>
        <Route path="/create-a-timer-quizz" element={<TimerQuizzCreation/>}/>
        <Route path="/modify-a-timer-quizz" element={<TimerQuizzCreation/>}/>
        <Route path="/modify-a-timer-quizz/:quizz_id" element={<TimerQuizzCreation/>}/>
        <Route path="/create-a-joker-quizz" element={<JokerQuizzCreation/>}/>
        <Route path="/modify-a-joker-quizz" element={<JokerQuizzCreation/>}/>
        <Route path="/modify-a-joker-quizz/:quizz_id" element={<JokerQuizzCreation/>}/>
        <Route path="/create-a-theme" element={<ThemeCreation/>}/>
        <Route path="/modify-a-theme" element={<ThemeCreation/>}/>
        <Route path="/modify-a-theme/:theme_id" element={<ThemeCreation/>}/>
        <Route path="/create-an-emission" element={<EmissionCreation/>}/>
        <Route path="/modify-an-emission" element={<EmissionCreation/>}/>
        <Route path="/modify-an-emission/:emission_id" element={<EmissionCreation/>}/>
        <Route path="/modify-account" element={<AccountUpdate/>}/>
        <Route path="/qr-temp" element={<QrShare/>}/>
        <Route path="/admin" element={<AdminGuard><Navigate to="/admin/backlog" replace /></AdminGuard>}/>
        <Route path="/admin/backlog" element={<AdminGuard><QuestionBacklog/></AdminGuard>}/>
        <Route path="/admin/dashboard" element={<AdminGuard superadmin><Dashboard/></AdminGuard>}/>
        <Route path="/admin/users" element={<AdminGuard superadmin><AdminUsers/></AdminGuard>}/>
        <Route path="/play/*" element={<Suspense fallback={<div className="loading"><div className="spinner" /></div>}><PlayRoutes/></Suspense>}/>
        {/* Adresse inconnue : retour à l'accueil plutôt qu'une page vide sous le header. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </KeyedRoutes>
    </Router>
  </AuthProvider>
  </ThemeProvider>
  </ErrorBoundary>
  ,
)
