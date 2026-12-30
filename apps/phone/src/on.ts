// On a page the small sounds are off until somebody switches them on. An app is quiet when its phone is: App.tsx sees to that.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
try { localStorage.setItem("orak.sound", "on"); } catch { /* then without */ }
export {};
