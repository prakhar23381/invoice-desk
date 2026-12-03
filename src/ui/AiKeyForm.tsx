"use client";
/** Provider + key form, shared by the first-visit prompt and the Settings card. */
import { Button, InlineNotification, PasswordInput, RadioButton, RadioButtonGroup } from "@carbon/react";
import { Locked } from "@carbon/icons-react";
import { useState } from "react";
import { saveAiKey, type AiKeyProvider, type AiKeyStatus } from "./ai-key";
import styles from "./AiKeyForm.module.scss";

export function AiKeyForm({ onSaved, compact }: { onSaved?: (s: AiKeyStatus) => void; compact?: boolean }) {
  const [provider, setProvider] = useState<AiKeyProvider>("claude");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const status = await saveAiKey(provider, value.trim());
      setValue("");
      onSaved?.(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={compact ? styles.compact : styles.form} onSubmit={submit}>
      <RadioButtonGroup
        legendText="Provider"
        name={compact ? "ai-key-provider-prompt" : "ai-key-provider"}
        valueSelected={provider}
        onChange={(v) => setProvider(v as AiKeyProvider)}
      >
        <RadioButton labelText="Claude (Anthropic)" value="claude" id={compact ? "p-claude" : "s-claude"} />
        <RadioButton labelText="Gemini (Google)" value="gemini" id={compact ? "p-gemini" : "s-gemini"} />
      </RadioButtonGroup>
      <PasswordInput
        id={compact ? "ai-key-prompt-value" : "ai-key-value"}
        labelText="API key"
        placeholder={provider === "claude" ? "sk-ant-…" : "Your Gemini API key"}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
      />
      <Button type="submit" kind="primary" size="md" renderIcon={Locked} disabled={saving || value.trim().length < 10}>
        {saving ? "Checking key…" : "Save key"}
      </Button>
      {error ? (
        <InlineNotification kind="error" title="Key not saved" subtitle={error} lowContrast hideCloseButton className={styles.error} />
      ) : null}
    </form>
  );
}
