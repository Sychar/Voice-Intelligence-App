export {};

declare global {
  interface Window {
    everlast?: {
      onHotkey: (callback: (payload: { action: string }) => void) => () => void;
      focus: () => Promise<boolean>;
      hide: () => Promise<boolean>;
      show: () => Promise<boolean>;
      autoPaste: () => Promise<{ ok: boolean; error?: string }>;
      writeClipboardText: (text: string) => Promise<{ ok: boolean; error?: string }>;
      readClipboardText: () => Promise<{ ok: boolean; text?: string; error?: string }>;
      getHotkey: () => Promise<{ ok: boolean; accelerator?: string | null; error?: string }>;
      setHotkey: (accelerator: string) => Promise<{ ok: boolean; accelerator?: string; error?: string }>;
      exportPdf: (html: string) => Promise<{ ok: boolean; base64?: string; error?: string }>;
      getLicenseStatus: () => Promise<{
        ok: boolean;
        entitled?: boolean;
        trialActive?: boolean;
        trialEndsAt?: number;
        daysLeftTrial?: number;
        licenseValid?: boolean;
        licenseSource?: string;
        hasLicenseKey?: boolean;
        error?: string;
      }>;
      activateLicense: (licenseKey: string) => Promise<{ ok: boolean; status?: unknown; error?: string }>;
      getConfig: () => Promise<{ ok: boolean; hasOpenAIKey?: boolean; error?: string }>;
      setOpenAIKey: (openaiApiKey: string) => Promise<{ ok: boolean; error?: string }>;
      transcribe: (
        audio: ArrayBuffer | Uint8Array,
        mimeType?: string,
        model?: string
      ) => Promise<{ ok: boolean; text?: string; error?: string }>;
      enrich: (payload: {
        transcript: string;
        mode: string;
        outputLanguage: string;
        template?: string;
        model?: string;
      }) => Promise<{ ok: boolean; markdown?: string; structured?: unknown; error?: string }>;
      setRecordingState: (isRecording: boolean) => void;
    };
  }
}
