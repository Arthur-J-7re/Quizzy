import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { ReactNode } from "react";
import { Socket, io } from "socket.io-client";
import { AuthContext } from './authentContext';
import { getToken } from '../tools/requestScheme';
const server_url = import.meta.env.VITE_SERVER_URL;


// Créer un contexte pour le socket
const SocketContext = createContext<Socket | null>(null);




interface SocketProviderProps {
  children: ReactNode;
}

export const SocketProvider: React.FC<SocketProviderProps> = ({ children })  => {

  const [socket, setSocket] = useState<Socket | null>(null);
  const auth = useContext(AuthContext);
  const lastUserId = useRef(auth?.user?.id);

  useEffect(() => {
    // Comme pour les requêtes HTTP (cf. requestScheme.ts) : un joueur qui a
    // ouvert la page via ngrok ou une IP locale doit passer par le proxy Vite
    // (même origine, /socket.io) plutôt que par l'URL absolue localhost:3000.
    const isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    // Le serveur lit l'identité dans ce JWT au handshake (relu à chaque reconnexion).
    const options = { auth: (cb: (data: object) => void) => cb({ token: getToken() }) };
    const socketInstance = isLocalHost
      ? io(server_url, options)
      : io(options);
    setSocket(socketInstance);

    // Déconnexion lors du démontage
    return () => {
      socketInstance.disconnect();
    };
  }, []);

  // Connexion/déconnexion du compte après le montage : on refait le handshake
  // pour que le serveur voie le nouveau token.
  useEffect(() => {
    if (lastUserId.current === auth?.user?.id) return;
    lastUserId.current = auth?.user?.id;
    if (socket?.connected) {
      socket.disconnect().connect();
    }
  }, [socket, auth?.user?.id]);

  return (
    <SocketContext.Provider value={socket}>
      {children}
    </SocketContext.Provider>
  );
};

// Utiliser le socket dans n'importe quel composant
export const useSocket = () => {
  return useContext(SocketContext);
};

