/** Rule thresholds and the demo switch, stored in the `settings` table. */
import { db, schema } from "../db";
import { DEFAULT_DEMO_SETTINGS, DEFAULT_RULE_SETTINGS, DemoSettings, RuleSettings } from "../lib/settings";

export interface AllSettings {
  rules: RuleSettings;
  demo: DemoSettings;
}

export async function getSettings(): Promise<AllSettings> {
  const rows = await db().select().from(schema.settings);
  const value = (key: string) => (rows.find((r) => r.key === key)?.value ?? {}) as object;
  return {
    rules: RuleSettings.parse({ ...DEFAULT_RULE_SETTINGS, ...value("rules") }),
    demo: DemoSettings.parse({ ...DEFAULT_DEMO_SETTINGS, ...value("demo") }),
  };
}

/** Merges a partial update into the stored settings; throws ZodError if invalid. */
export async function updateSettings(patch: { rules?: Partial<RuleSettings>; demo?: Partial<DemoSettings> }): Promise<AllSettings> {
  const current = await getSettings();
  const next: AllSettings = {
    rules: RuleSettings.parse({ ...current.rules, ...patch.rules }),
    demo: DemoSettings.parse({ ...current.demo, ...patch.demo }),
  };
  for (const key of ["rules", "demo"] as const) {
    await db()
      .insert(schema.settings)
      .values({ key, value: next[key] })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: next[key] } });
  }
  return next;
}

export const SETTINGS_DEFAULTS: AllSettings = { rules: DEFAULT_RULE_SETTINGS, demo: DEFAULT_DEMO_SETTINGS };
