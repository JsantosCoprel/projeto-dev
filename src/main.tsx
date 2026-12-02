import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./index.css";
import { registrarTriggers } from "@/data/triggers";
import { migrarTemaEscuro, seedSeVazio } from "@/data/seed";
import { migrarProjetosV2, seedConhecimento } from "@/data/seedV2";

registrarTriggers();

// Service worker que serve anexos/materiais guardados no navegador (modo teste).
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw-storage.js").catch((e) => console.warn("SW storage:", e));
}

seedSeVazio()
  .then(() => migrarTemaEscuro())
  .then(() => migrarProjetosV2())
  .then(() => seedConhecimento())
  .catch((e) => console.error("Falha ao criar dados de exemplo", e))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  });
