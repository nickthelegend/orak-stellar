// Connect your Orak: one button, the browser's own list of ports, and this page talks to the phone in your hand. No program in
// between. A browser that can't do that says so and offers the Orak that runs in it. The bridge stays, for the command line.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense } from "react";
import { Page } from "../components/Shell";
import "../app/app.css";

const Connect = lazy(() => import("../app/Connect"));
export default function Start() {
  return <Page tone="deck" cta={false}><Suspense fallback={<div className="desk plug" />}><Connect /></Suspense></Page>;
}
