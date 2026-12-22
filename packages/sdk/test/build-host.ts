// The firmware's logic as a program for this computer, built once before the tests that drive it.
import { execFileSync } from "node:child_process";
export default () => void execFileSync("make", ["-s", "-C", "../../firmware/test", "build/orak-host"], { stdio: "inherit" });
