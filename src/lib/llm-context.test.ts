import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { activeModel, activeProvider } from "./llm";
import { userKey, withUserKey } from "./llm-context";
import { AI_KEY_COOKIE, maskKey, openKey, sealKey, userKeyFrom } from "../server/ai-key";

const req = (cookie?: string) => new Request("http://x/api/runs", { method: "POST", headers: cookie ? { cookie } : {} });

describe("bring your own key", () => {
  const saved = process.env.LLM_PROVIDER;
  beforeAll(() => {
    process.env.AI_KEY_SECRET ??= "test-secret";
  });
  afterEach(() => {
    process.env.LLM_PROVIDER = saved;
  });

  it("encrypts the key so the cookie doesn't contain it, and reads it back", () => {
    const sealed = sealKey({ provider: "claude", apiKey: "sk-ant-secret-123456" });
    expect(sealed).not.toContain("sk-ant");
    expect(openKey(sealed)).toEqual({ provider: "claude", apiKey: "sk-ant-secret-123456" });
    expect(userKeyFrom(req(`theme=dark; ${AI_KEY_COOKIE}=${sealed}`))).toEqual({ provider: "claude", apiKey: "sk-ant-secret-123456" });
  });

  it("rejects tampered or missing cookies", () => {
    const sealed = sealKey({ provider: "gemini", apiKey: "AIza-secret-123456" });
    const tampered = sealed.slice(0, -2) + (sealed.endsWith("A") ? "BB" : "AA");
    expect(openKey(tampered)).toBeUndefined();
    expect(openKey("not-a-cookie")).toBeUndefined();
    expect(userKeyFrom(req())).toBeUndefined();
  });

  it("only ever shows a masked hint", () => {
    expect(maskKey("sk-ant-api03-abcdefghijkl")).toBe("sk-ant…ijkl");
  });

  it("uses the reviewer's provider inside the run, and the server default outside it", async () => {
    process.env.LLM_PROVIDER = "gemini";
    expect(activeProvider()).toBe("gemini");
    await withUserKey({ provider: "claude", apiKey: "sk-ant-x" }, async () => {
      await Promise.resolve(); // survives async hops, like the pipeline's awaits
      expect(activeProvider()).toBe("claude");
      expect(activeModel()).toMatch(/^claude-/);
      expect(userKey()?.apiKey).toBe("sk-ant-x");
    });
    expect(activeProvider()).toBe("gemini");
    expect(userKey()).toBeUndefined();
  });

  it("changes nothing when no key was saved", () => {
    process.env.LLM_PROVIDER = "claude";
    expect(withUserKey(undefined, () => activeProvider())).toBe("claude");
  });
});
