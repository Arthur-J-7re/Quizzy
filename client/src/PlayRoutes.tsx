import './index.css'
import { useSocket } from './context/socketContext.tsx';
import { SocketProvider } from './context/socketContext.tsx'
import { UsernameProvider } from './context/usernameContext.tsx';
import { useContext, useEffect } from "react";
import { AuthContext } from "./context/authentContext";

import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import {GameHome} from './pages/Game/HomeGame/GameHomePage.tsx'
import CreateRoom from './component/CreateRoom/CreateRoom';
import RoomHub from './pages/Game/RoomPage/RoomHub.tsx';
import { Joiner } from './pages/Game/HomeGame/Joiner.tsx';
import ShowPage from './pages/Show/ShowPage.tsx';
import { DuoPage } from './pages/Game/Duo/DuoPage.tsx';
import { DuelSetup } from './pages/Game/Duo/DuelSetup.tsx';
import { MasqueMotSetup } from './pages/Game/Duo/MasqueMotSetup.tsx';
import { Leaderboard } from './pages/Game/Duo/Leaderboard.tsx';
import { SoloPage } from './pages/Game/Solo/SoloPage.tsx';
import { TrainingPage } from './pages/Game/Solo/TrainingPage.tsx';
import { ChallengeList } from './pages/Game/Solo/ChallengeList.tsx';
import { ChallengePlay } from './pages/Game/Solo/ChallengePlay.tsx';
export default function PlayRoutes (){
    return (
        <SocketProvider>
            <UsernameProvider>
                <PlayRoutesContent />
            </UsernameProvider>
        </SocketProvider>
    )
}

function PlayRoutesContent (){
    const socket = useSocket();
    const auth = useContext(AuthContext);

    useEffect(()=>{
        if (socket){
            socket.emit("connectionRouter", {username : auth? auth.user?.Username : ""})
        }
    }, [socket, auth])

    const location = useLocation();
    return (
        // Une page = une instance neuve (cf. KeyedRoutes dans main.tsx), sans toucher au socket.
        <div key={location.pathname} className="fxPage">
            <Routes>
                <Route path="/" element={<GameHome />} />
                <Route path='/creer' element={<CreateRoom />} />
                <Route path='/salon/:room_id' element={<RoomHub/>} />
                <Route path='/rejoindre' element={<Joiner/>}/>
                <Route path='/ecran/:room_id' element={<ShowPage/>}/>
                <Route path='/duo' element={<DuoPage/>}/>
                <Route path='/duo/duel/:opponent' element={<DuelSetup/>}/>
                <Route path='/duo/masque-mot' element={<MasqueMotSetup/>}/>
                <Route path='/classements' element={<Leaderboard/>}/>
                <Route path='/solo' element={<SoloPage/>}/>
                <Route path='/solo/entrainement' element={<TrainingPage/>}/>
                <Route path='/solo/defis' element={<ChallengeList/>}/>
                <Route path='/solo/defis/:id' element={<ChallengePlay/>}/>
                <Route path='*' element={<Navigate to="/" replace />} />
            </Routes>
        </div>
    )
}
