import { createPlanoramaServer } from './src/server/app.mjs';

const { server, config } = createPlanoramaServer();

server.listen(config.port, config.host, () => {
  const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
  console.log(`Planorama listening at http://${displayHost}:${config.port}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down Planorama cleanly...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
