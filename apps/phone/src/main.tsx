// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import "./on"; // first: the sounds read it when they load
import "@web/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
window.Phone.ready();
