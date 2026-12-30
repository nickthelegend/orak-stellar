// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import "./styles.css"; // first: the pages' own styles build on it
import "./components/motion.css";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import AppPage from "./pages/AppPage";
import Costs from "./pages/Costs";
import Device from "./pages/Device";
import Docs from "./pages/Docs";
import Extension from "./pages/Extension";
import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound";
import Privacy from "./pages/Privacy";
import Start from "./pages/Start";
// The browser Orak and the Stellar SDK load only on the pages that sign or read the chain.
const Try = lazy(() => import("./pages/Try"));
const Ring = lazy(() => import("./pages/Ring"));
const Sign = lazy(() => import("./pages/Sign"));
const Friend = lazy(() => import("./pages/Friend"));
const Shop = lazy(() => import("./pages/Shop"));
const Flash = lazy(() => import("./pages/Flash"));
import { MotionRoot, RouteFade } from "./components/motion";
import { Stopped } from "./components/Stopped";

/** Route changes fade with a small rise. Keyed by the first path segment, so the account app's own tabs stay mounted. */
function AppRoutes() {
  const loc = useLocation();
  return (
    <Stopped at={loc.pathname}>
      <RouteFade id={loc.pathname.split("/")[1]}>
        <Routes location={loc}>
          <Route path="/" element={<Landing />} />
          <Route path="/try/*" element={<Suspense fallback={<div className="stage-wait" />}><Try /></Suspense>} />
          <Route path="/ring" element={<Suspense fallback={<div className="stage-wait" />}><Ring /></Suspense>} />
          <Route path="/sign" element={<Suspense fallback={<div className="stage-wait" />}><Sign /></Suspense>} />
          <Route path="/friend" element={<Suspense fallback={<div className="stage-wait" />}><Friend /></Suspense>} />
          <Route path="/shop" element={<Suspense fallback={<div className="stage-wait" />}><Shop /></Suspense>} />
          <Route path="/flash" element={<Suspense fallback={<div className="stage-wait" />}><Flash /></Suspense>} />
          <Route path="/start" element={<Start />} />
          <Route path="/extension" element={<Extension />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/app/*" element={<AppPage />} />
          <Route path="/costs" element={<Costs />} />
          <Route path="/device" element={<Device />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </RouteFade>
    </Stopped>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionRoot>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </MotionRoot>
  </StrictMode>,
);
