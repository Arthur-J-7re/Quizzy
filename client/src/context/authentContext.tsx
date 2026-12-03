import { createContext, useState, useEffect, ReactNode } from "react";
import makeRequest, { SESSION_EXPIRED_EVENT } from '../tools/requestScheme';
import type { UserRole } from "shared-types";

// Définition du type User
interface User {
  id: number;
  Username: string;
  currentRoom : string;
  token: string;
  role: UserRole;
}

// Définition du type pour le contexte d'authentification
interface AuthContextType {
  user: User | null;
  login: (userData: User) => void;
  logout: () => void;
  updateUser: (usrename : string) => void;
  /** Vrai une fois le rôle relu auprès du serveur (ou la relecture échouée). */
  roleChecked: boolean;
}

// Création du contexte avec un type explicite
export const AuthContext = createContext<AuthContextType | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

// Vérifie si le token est expiré
const isTokenExpired = (token: string): boolean => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const expiration = payload.exp * 1000;
    return Date.now() > expiration;
  } catch (error) {
    console.error("Failed to parse token", error);
    return true;
  }
};

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      try {
        const parsedUser: User = JSON.parse(storedUser);
        return parsedUser.token && !isTokenExpired(parsedUser.token) ? parsedUser : null;
      } catch (error) {
        console.error("Erreur lors du parsing de l'utilisateur :", error);
      }
    }
    return null;
  });

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) { 
      try {
        const parsedUser: User = JSON.parse(storedUser);
        if (parsedUser.token && isTokenExpired(parsedUser.token)) {
          logout();
        } else {
          setUser(parsedUser);
        }
      } catch (error) {
        console.error("Erreur lors du parsing de l'utilisateur :", error);
      }
    }
  }, []);
  
  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // Le rôle reçu à la connexion restait figé dans le localStorage : un joueur
  // nommé admin ne voyait pas l'espace admin (et un admin retiré le voyait
  // encore) jusqu'à sa reconnexion. On le relit au chargement et à chaque
  // retour sur l'onglet ; le serveur (requireRole) reste seul juge des droits.
  const token = user?.token;
  const [checkedToken, setCheckedToken] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    const refreshRole = () => {
      makeRequest("/user/role")
        .then((res: { role?: UserRole }) => {
          if (!res?.role) return;
          setUser((current) => {
            if (!current || current.token !== token || current.role === res.role) return current;
            const updated = { ...current, role: res.role as UserRole };
            localStorage.setItem("user", JSON.stringify(updated));
            return updated;
          });
        })
        .catch(() => { /* hors ligne : on garde le rôle connu */ })
        .finally(() => setCheckedToken(token));
    };
    refreshRole();
    const onVisible = () => { if (document.visibilityState === "visible") refreshRole(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [token]);

  // Fonction de connexion
  const login = (userData: User) => {
    setUser(userData);
    localStorage.setItem("user", JSON.stringify(userData));
  };

  // Fonction de déconnexion
  const logout = () => {
    setUser(null);
    localStorage.removeItem("user");
  };

  // Ne mettait à jour que le localStorage : l'interface continuait d'afficher
  // l'ancien pseudo jusqu'au rechargement. Et JSON.parse("") levait quand
  // aucun utilisateur n'était stocké.
  const updateUser = (new_username : string) => {
    setUser((current) => {
      if (!current) {
        console.warn("Aucun utilisateur connecté à mettre à jour");
        return current;
      }
      const updated = { ...current, Username: new_username };
      localStorage.setItem("user", JSON.stringify(updated));
      return updated;
    });
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser, roleChecked: !token || checkedToken === token }}>
      {children}
    </AuthContext.Provider>
  );
};

