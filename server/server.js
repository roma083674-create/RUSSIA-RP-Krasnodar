const http = require("node:http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 100);
const clients = new Map();

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, service: "russia-rp-server", players: clients.size }));
  }
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("RUSSIA RP multiplayer server is running\n");
});

const wss = new WebSocketServer({ server, path: "/ws" });

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function broadcast(data, except) {
  for (const ws of wss.clients) if (ws !== except) send(ws, data);
}
function safeText(value, max = 180) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

wss.on("connection", (ws) => {
  if (clients.size >= MAX_PLAYERS) {
    send(ws, { type: "error", code: "SERVER_FULL", message: "Сервер заполнен" });
    return ws.close(1013, "Server full");
  }

  const id = require("node:crypto").randomUUID();
  const player = { id, name: "Игрок", x: 0, y: 0, z: 0, heading: 0 };
  clients.set(ws, player);

  send(ws, { type: "welcome", playerId: id, players: [...clients.values()] });
  broadcast({ type: "player_joined", player }, ws);

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return send(ws, { type: "error", code: "BAD_JSON" }); }

    if (msg.type === "set_name") {
      const name = safeText(msg.name, 24);
      if (name) player.name = name;
      return broadcast({ type: "player_updated", player }, ws);
    }
    if (msg.type === "position") {
      for (const key of ["x", "y", "z", "heading"]) {
        if (Number.isFinite(msg[key])) player[key] = Math.max(-1000000, Math.min(1000000, msg[key]));
      }
      return broadcast({ type: "player_moved", player }, ws);
    }
    if (msg.type === "chat") {
      const text = safeText(msg.text, 300);
      if (text) broadcast({ type: "chat", playerId: id, name: player.name, text, at: Date.now() });
      return;
    }
    if (msg.type === "ping") return send(ws, { type: "pong", at: Date.now() });
    send(ws, { type: "error", code: "UNKNOWN_MESSAGE" });
  });

  ws.on("close", () => {
    clients.delete(ws);
    broadcast({ type: "player_left", playerId: id });
  });
  ws.on("error", () => {});
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`RUSSIA RP server listening on :${PORT}`);
});
