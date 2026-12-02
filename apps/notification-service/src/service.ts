import express from "express";
export function createApp(probe: () => Promise<void>) {
  const app = express();
  app.get("/health", async (_request, response) => {
    try {
      await probe();
      response.status(200).json({ status: "ok" });
    } catch {
      response.status(503).json({ status: "unavailable" });
    }
  });
  return app;
}
