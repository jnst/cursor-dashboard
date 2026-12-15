import "server-only";

interface ServerEnv {
  cloudAgentsApiKey: string | null;
  cloudAgentsApiBaseUrlOverride: string | null;
  githubToken: string | null;
}

export const getServerEnv = (): ServerEnv => ({
  cloudAgentsApiKey: readEnv("CLOUD_AGENTS_API_KEY"),
  cloudAgentsApiBaseUrlOverride: readEnv("CLOUD_AGENTS_API_BASE_URL"),
  githubToken: readEnv("GITHUB_TOKEN"),
});

const readEnv = (name: string): string | null =>
  process.env[name]?.trim() || null;
