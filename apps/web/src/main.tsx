// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppPage from "./pages/AppPage";
import Costs from "./pages/Costs";
import Device from "./pages/Device";
import Docs from "./pages/Docs";
import Landing from "./pages/Landing";
import Start from "./pages/Start";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/start" element={<Start />} />
        <Route path="/app/*" element={<AppPage />} />
        <Route path="/costs" element={<Costs />} />
        <Route path="/device" element={<Device />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
