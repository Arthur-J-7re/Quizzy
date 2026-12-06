import dotenv from 'dotenv';
dotenv.config();

import { Socket } from "socket.io";
import mongoose from "./db";
import cors from "cors";
import routes from "./routes/appRoutes";
import roomSocket from "./GameFunction/RoomFunction";
import threadSocket from "./GameFunction/ThreadFunction";
import duelSocket from "./GameFunction/DuelFunction";
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { networkInterfaces } from 'node:os';
import isAllowedOrigin from "./utils/allowedOrigin";
import errorHandler from "./utils/errorHandler";
import { userIdFromToken } from "./utils/jwt";
import { initSocial } from "./social/socialSocket";

const app = express();

// Derrière un reverse proxy (nginx, Caddy, hébergeur...), req.ip vaut l'IP du
// proxy : TRUST_PROXY=1 (nombre de proxys devant le serveur) fait lire la vraie
// IP client dans X-Forwarded-For. Jamais activé sans proxy : l'en-tête serait
// alors falsifiable par le client et contournerait les quotas.
const trustProxy = process.env.TRUST_PROXY;
if (trustProxy) app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});
app.use(cors({ origin: (origin, callback) => callback(null, isAllowedOrigin(origin)) }));
const server = createServer(app);
export const io = new Server(server, {
    cors: {
        origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
        methods: ["GET", "POST", "PUT", "DELETE"],
        allowedHeaders: ["Content-Type", "Authorization"]
    }
});

(async () => {
    try {
      if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not defined in the environment variables.");
      }
      await mongoose.connect(process.env.MONGO_URI);
      console.log("Connexion réussie avec la base de données");
    } catch (error){
      if (error instanceof Error) {
        console.error(error.message);
      } else {
        console.error("Une erreur inconnue est survenue", error);
      }
    }
  })();

// Identité du compte lue dans le JWT du handshake, jamais dans un message du
// client. Sans token (ou token invalide) : invité, socket.data.userId absent.
io.use((socket, next) => {
  socket.data.userId = userIdFromToken(socket.handshake.auth?.token);
  next();
});

io.on('connection',(socket : Socket ) => {
  roomSocket(io, socket);
  // threadSocket n'était jamais branché : les événements startGame,
  // answerToQuestion et setMode partaient du client dans le vide.
  threadSocket(io, socket);
  // Duels de la page Duo : files d'attente et lobby « Prêt ».
  duelSocket(io, socket);
});

// Bulle d'amis (présence, messages, invitations) : namespace /social, comptes seulement.
initSocial(io);

app.use(express.json());

// Permet au client de retrouver l'URL publiquement joignable (tunnel ngrok en
// mode jeu local, ou IP du réseau local à défaut) pour partager le lien d'un salon.
app.get("/connection-url", async (_req: express.Request, res: express.Response): Promise<void> => {
  // Outil du mode jeu local uniquement : en prod il révélerait l'IP interne du
  // serveur (le client retombe alors sur son origine courante, cf. RoomLink).
  if (process.env.NODE_ENV === "production") {
    res.status(404).end();
    return;
  }
  try {
    const response = await fetch("http://localhost:4040/api/tunnels");
    const data: any = await response.json();
    const tunnel = data.tunnels?.find((t: any) => t.proto === "https");
    if (tunnel?.public_url) {
      res.json({ url: tunnel.public_url, isNgrok: true });
      return;
    }
  } catch {
    // pas d'agent ngrok local actif, on retombe sur l'IP locale
  }

  const interfaces = networkInterfaces();
  for (const list of Object.values(interfaces)) {
    for (const info of list ?? []) {
      if (info.family === "IPv4" && !info.internal) {
        res.json({ url: `http://${info.address}:5180`, isNgrok: false });
        return;
      }
    }
  }

  res.json({ url: "http://localhost:5180", isNgrok: false });
});

app.use("/", routes);

// Doit rester le dernier middleware : c'est lui qui traduit les exceptions des
// routes en réponses HTTP (400 / 403 / 404 / 500) au lieu d'un 200 vide.
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, () => {
  console.log(`server running on port ${PORT}.`);
});
