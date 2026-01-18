import fs from "node:fs";
import path from "node:path";

type EverlastConfig = {
  openaiApiKey?: string;
};

export function getOpenAIApiKey(): string | null {
  const envKey = process.env.OPENAI_API_KEY?.trim();
  if (envKey) return envKey;

  const userData = process.env.EVERLAST_USER_DATA?.trim();
  if (!userData) return null;

  try {
    const raw = fs.readFileSync(path.join(userData, "config.json"), "utf8");
    const json = JSON.parse(raw) as EverlastConfig;
    const key = typeof json.openaiApiKey === "string" ? json.openaiApiKey.trim() : "";
    return key || null;
  } catch {
    return null;
  }
}

