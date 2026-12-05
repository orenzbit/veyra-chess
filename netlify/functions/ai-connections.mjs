import { createAIConnectionsHandler } from './lib/ai-connection-service.mjs';

export const createHandler = createAIConnectionsHandler;
export const handler = createHandler();
