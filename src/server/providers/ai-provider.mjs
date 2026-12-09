/**
 * Clean AI provider abstraction so additional model providers can be added
 * without modifying orchestrator, intake, or validation business logic.
 */

export class ProviderError extends Error {
  constructor(
    message,
    { code = 'PROVIDER_ERROR', status = 502, retryable = false, retryAfterMs = 0 } = {}
  ) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

export class AIProvider {
  constructor(name) {
    this.name = name;
  }

  async testConnection(_params) {
    throw new Error('AIProvider.testConnection must be implemented by subclass.');
  }

  async generateStructured(_params) {
    throw new Error('AIProvider.generateStructured must be implemented by subclass.');
  }
}
