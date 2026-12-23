import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend");
const python =
  process.env.E2E_BACKEND_PYTHON ||
  path.join(backendDir, ".venv", "Scripts", "python.exe");

const env = {
  ...process.env,
  DB_NAME: "deepseek_chat_test",
  LLM_PROVIDER: "mock",
  SEARCH_PROVIDER: "mock",
  JWT_SECRET: "e2e-secret-key-with-at-least-32-chars",
  MOCK_STREAM_DELAY_MS: "35",
};

const migrate = spawnSync(python, ["-m", "alembic", "upgrade", "head"], {
  cwd: backendDir,
  env,
  stdio: "inherit",
});
if (migrate.error) {
  console.error(`Failed to start backend Python (${python}):`, migrate.error.message);
  process.exit(1);
}
if (migrate.status !== 0) {
  process.exit(migrate.status ?? 1);
}

const server = spawn(
  python,
  ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
  { cwd: backendDir, env, stdio: "inherit" },
);
server.on("exit", (code) => process.exit(code ?? 1));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.kill(signal);
  });
}
