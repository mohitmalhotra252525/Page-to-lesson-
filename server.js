import { createServer } from './src/server.js';

// Vercel imports this entrypoint. Start the HTTP server at module load, not
// behind the direct-CLI guard in src/server.js. Do not use a local family
// database in the serverless deployment; the standalone server is unchanged.
const server = createServer();
server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
