import http from 'node:http';
import { loadConfig, loadDotEnv } from './config.mjs';
import { GeminiProvider } from './providers/gemini-provider.mjs';
import { createRequestHandler } from './routes.mjs';

export function createPlanoramaServer({ config: customConfig, provider: customProvider } = {}) {
  loadDotEnv();
  const baseConfig = loadConfig();
  const config = customConfig ? { ...baseConfig, ...customConfig } : baseConfig;
  const provider = customProvider || new GeminiProvider({ timeoutMs: config.aiTimeoutMs });

  const handler = createRequestHandler({ config, provider });
  const server = http.createServer(handler);
  server.requestTimeout = 130_000;
  server.headersTimeout = 15_000;

  return { server, config, provider };
}
