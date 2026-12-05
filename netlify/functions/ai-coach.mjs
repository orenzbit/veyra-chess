import { createAIChatHandler } from './lib/ai-chat-service.mjs';

export const createHandler = createAIChatHandler;
export const handler = createHandler();
