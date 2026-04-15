// Auth: API key in the "X-Api-Key" header.
// Set TINY_API_KEY in your environment, or call configure() in tests.

export interface AuthConfig {
  apiKey: string;
}

let config: AuthConfig | null = null;

export function configure(partial: Partial<AuthConfig>): void {
  config = { ...(config ?? loadFromEnv()), ...partial };
}

function loadFromEnv(): AuthConfig {
  const apiKey = process.env.TINY_API_KEY;
  if (!apiKey) {
    throw new Error(
      'TINY_API_KEY is not set. Set it in your environment or call configure({ apiKey }).',
    );
  }
  return { apiKey };
}

export function applyAuth(headers: Record<string, string>, _url: URL): void {
  const cfg = config ?? (config = loadFromEnv());
  headers['X-Api-Key'] = cfg.apiKey;
}
