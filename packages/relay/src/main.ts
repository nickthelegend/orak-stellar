// Starts the relay. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { serve } from "./relay.ts";

const port = Number(process.env.PORT ?? 7540), server = serve();
server.listen(port, process.env.HOST ?? "127.0.0.1", () => console.log(`orak relay on ${port}`));
for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => (server.close(), server.closeAllConnections(), process.exit(0)));
