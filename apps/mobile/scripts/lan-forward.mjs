// Dev-only: the Archloom services listen on localhost; this exposes express-api (3001), diagram-service (3003) and tutor-service (3004)
// on the Mac's Wi-Fi address so a phone in Expo Go can reach them. Anyone on the same Wi-Fi can too: stop it after testing.
import net from "node:net";
import os from "node:os";
const lan = Object.values(os.networkInterfaces()).flat().find(a => a?.family === "IPv4" && !a.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))?.address;
if (!lan) throw new Error("No private Wi-Fi address found");
for (const port of [3001, 3003, 3004])
  net.createServer(c => { console.log(`${new Date().toISOString()} ${c.remoteAddress} -> :${port}`); const u = net.connect(port, "localhost"); c.pipe(u).pipe(c); u.on("error", () => c.destroy()); c.on("error", () => u.destroy()); })
    .listen(port, lan, () => console.log(`${lan}:${port} -> localhost:${port}`));
