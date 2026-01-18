import OpenAI from "openai";
import { NextResponse } from "next/server";
import { getOpenAIApiKey } from "@/lib/everlastConfig";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) return NextResponse.json({ error: "Missing OpenAI API key (set OPENAI_API_KEY or configure it in Settings)" }, { status: 500 });

  const form = await req.formData();
  const file = form.get("file");
  const modelField = form.get("model");
  const model = typeof modelField === "string" && modelField.trim() ? modelField.trim() : undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing audio file (form field: file)" }, { status: 400 });
  }

  const openai = new OpenAI({ apiKey });

  const transcription = await openai.audio.transcriptions.create({
    file,
    model: model || process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1"
  });

  return NextResponse.json({ text: transcription.text });
}
