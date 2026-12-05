import { requestOpenAiCompatible } from './ai-security.mjs';

export const OPENAI_COMPATIBLE_ADAPTER_ID = 'openai-compatible-chat-completions';
export const DEFAULT_COACH_MAX_OUTPUT_TOKENS = 600;
export const MAX_COACH_OUTPUT_TOKENS = 8_192;

function fail(code) {
  throw new Error(code);
}

function boundedTokenLimit(value = DEFAULT_COACH_MAX_OUTPUT_TOKENS) {
  if (!Number.isInteger(value) || value < 64 || value > MAX_COACH_OUTPUT_TOKENS) {
    fail('AI_PROVIDER_OUTPUT_LIMIT_INVALID');
  }
  return value;
}

function safeUsageNumber(value) {
  return Number.isInteger(value) && value >= 0 && value <= 10_000_000 ? value : null;
}

function extractText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

/**
 * Normalize the common Chat Completions response shape.
 * Provider payloads are deliberately not returned to the UI or persisted.
 */
export function normalizeOpenAiChatResponse(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('AI_PROVIDER_INVALID_RESPONSE');
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
  const message = choice?.message;
  if (message?.tool_calls != null || message?.function_call != null || ['tool_calls','function_call'].includes(choice?.finish_reason)) fail('AI_PROVIDER_UNSUPPORTED_ACTION');
  const text = extractText(message?.content).trim();
  if (!text) fail('AI_PROVIDER_EMPTY_RESPONSE');

  const usage = payload.usage && typeof payload.usage === 'object' ? payload.usage : {};
  return {
    text,
    usage: {
      inputTokens: safeUsageNumber(usage.prompt_tokens),
      outputTokens: safeUsageNumber(usage.completion_tokens),
      totalTokens: safeUsageNumber(usage.total_tokens),
    },
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason.slice(0, 80) : null,
    providerRequestId: typeof payload.id === 'string' ? payload.id.slice(0, 200) : null,
    providerModel: typeof payload.model === 'string' ? payload.model.slice(0, 200) : null,
  };
}

function createOpenAiCompatibleAdapter({ request = requestOpenAiCompatible } = {}) {
  return Object.freeze({
    id: OPENAI_COMPATIBLE_ADAPTER_ID,
    displayName: 'OpenAI-compatible Chat Completions',
    protocol: 'chat-completions',
    version: 1,
    capabilities: Object.freeze({
      text: true,
      modelDiscovery: false,
      streaming: false,
      tools: false,
      vision: false,
      jsonMode: false,
      serverSideChessAnalysis: false,
    }),
    async send({ baseUrl, apiKey, modelId, messages, maxOutputTokens } = {}, dependencies = {}) {
      if (typeof modelId !== 'string' || !modelId.trim() || modelId.length > 200 || /[\r\n\u0000-\u001f]/.test(modelId)) {
        fail('AI_PROVIDER_MODEL_INVALID');
      }
      const outputLimit = boundedTokenLimit(maxOutputTokens);
      const requestFn = dependencies.requestOpenAiCompatible || request;
      const transportDependencies = dependencies.transportDependencies || {};
      const payload = await requestFn({
        baseUrl,
        apiKey,
        model: modelId.trim(),
        messages,
        maxOutputTokens: outputLimit,
      }, transportDependencies);
      return normalizeOpenAiChatResponse(payload);
    },
  });
}

const OPENAI_COMPATIBLE = createOpenAiCompatibleAdapter();

const REGISTRY = Object.freeze({
  [OPENAI_COMPATIBLE_ADAPTER_ID]: OPENAI_COMPATIBLE,
});

/**
 * Only adapters compiled into Veyra are executable.
 * Users can choose connection settings, but cannot upload or execute adapter code.
 */
export function getAIProviderAdapter(adapterId) {
  if (typeof adapterId !== 'string') return null;
  return Object.hasOwn(REGISTRY, adapterId) ? REGISTRY[adapterId] : null;
}

export function listAIProviderAdapters() {
  return Object.values(REGISTRY).map((adapter) => ({
    id: adapter.id,
    displayName: adapter.displayName,
    protocol: adapter.protocol,
    version: adapter.version,
    capabilities: { ...adapter.capabilities },
  }));
}

/**
 * Manual provider selection: exactly the selected adapter and connection are used.
 * There is intentionally no silent fallback to another model or provider.
 */
export async function sendWithAIProvider({ adapterId, connection, messages, maxOutputTokens } = {}, dependencies = {}) {
  const adapter = getAIProviderAdapter(adapterId);
  if (!adapter) fail('AI_PROVIDER_ADAPTER_UNSUPPORTED');
  if (!connection || typeof connection !== 'object' || Array.isArray(connection)) fail('AI_PROVIDER_CONNECTION_INVALID');
  return adapter.send({
    baseUrl: connection.baseUrl,
    apiKey: connection.apiKey,
    modelId: connection.modelId,
    messages,
    maxOutputTokens,
  }, dependencies);
}
