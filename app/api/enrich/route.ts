import OpenAI from "openai";
import { NextResponse } from "next/server";
import { getOpenAIApiKey } from "@/lib/everlastConfig";

export const runtime = "nodejs";

type EnrichMode = "note" | "tasks" | "email" | "meeting";
type OutputLanguage = "auto" | "de" | "en" | "fr" | "es" | "it";

function buildInstructions(mode: EnrichMode) {
  switch (mode) {
    case "meeting":
      return "Erstelle Meeting-Notizen (Agenda, Entscheidungen, Risiken, offene Punkte).";
    case "tasks":
      return "Extrahiere eine klare Task-Liste (Aufgaben, Owner falls genannt, Due Dates falls genannt, Next steps).";
    case "email":
      return "Schreibe einen kurzen, professionellen E-Mail-Entwurf, der den Inhalt sinnvoll zusammenfasst.";
    case "note":
    default:
      return "Erstelle eine strukturierte Notiz, die direkt in Obsidian/Notion/Confluence kopiert werden kann.";
  }
}

function languageInstruction(lang: OutputLanguage) {
  switch (lang) {
    case "de":
      return "Schreibe den Output auf Deutsch.";
    case "en":
      return "Write the output in English.";
    case "fr":
      return "Rédige la sortie en français.";
    case "es":
      return "Redacta la salida en español.";
    case "it":
      return "Scrivi l'output in italiano.";
    case "auto":
    default:
      return "Verwende die Sprache, die zum Transkript am besten passt.";
  }
}

export async function POST(req: Request) {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) return NextResponse.json({ error: "Missing OpenAI API key (set OPENAI_API_KEY or configure it in Settings)" }, { status: 500 });

  const body = (await req.json().catch(() => null)) as null | {
    transcript?: string;
    mode?: EnrichMode;
    outputLanguage?: OutputLanguage;
    template?: string;
    model?: string;
  };

  const transcript = body?.transcript?.trim();
  const mode = body?.mode || "note";
  const outputLanguage = body?.outputLanguage || "auto";
  const template = body?.template?.trim();
  const model = body?.model?.trim();

  if (!transcript) {
    return NextResponse.json({ error: "Missing transcript" }, { status: 400 });
  }

  const openai = new OpenAI({ apiKey });
  const instructions = buildInstructions(mode);
  const lang = languageInstruction(outputLanguage);

  const completion = await openai.chat.completions.create({
    model: model || process.env.OPENAI_ENRICH_MODEL || "gpt-4o-mini",
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Du bist ein Assistent, der gesprochene Notizen in direkt nutzbare, gut formatierte Outputs verwandelt. Antworte IMMER als valides JSON."
      },
      {
        role: "user",
        content: [
          `Aufgabe: ${instructions}`,
          `Sprache: ${lang}`,
          template ? `Zusatzvorgaben (Template):\n${template}` : "",
          "",
          "Gib ein JSON Objekt mit diesen Feldern zurück:",
          "- markdown: string (haupt-Output als Markdown, fertig zum Kopieren)",
          "- structured: object (optional, maschinenlesbar; title/summary/key_points/action_items/tags)",
          "",
          "Transkript:",
          transcript
        ]
          .filter(Boolean)
          .join("\n")
      }
    ]
  });

  const content = completion.choices[0]?.message?.content || "{}";

  try {
    const parsed = JSON.parse(content) as { markdown?: string; structured?: unknown };
    if (!parsed.markdown || typeof parsed.markdown !== "string") {
      return NextResponse.json({ error: "Model returned invalid JSON (missing markdown)" }, { status: 502 });
    }
    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json({ error: "Model returned non-JSON content" }, { status: 502 });
  }
}
