import { describe, expect, it } from "vitest";
import { compileConstraints } from "../src/core/constraints.js";
import { validateMatrix } from "../src/core/validate.js";

const parameters = {
  OS: ["Windows", "Linux"],
  Browser: ["Chrome", "Safari"],
  Plan: ["Free", "Pro"],
  Currency: ["USD", "VND"],
};

function engineWith(constraints: unknown[]) {
  return compileConstraints(validateMatrix({ parameters, constraints }));
}

function row(overrides: Record<string, string> = {}): Record<string, string> {
  return { OS: "Windows", Browser: "Chrome", Plan: "Free", Currency: "USD", ...overrides };
}

describe("constraint engine: exclude", () => {
  it("excludes a row matching one key and value", () => {
    const engine = engineWith([{ exclude: { OS: "Linux" } }]);
    expect(engine.isValidRow(row({ OS: "Linux" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Windows" }))).toBe(true);
  });

  it("treats an array value as any-of", () => {
    const engine = engineWith([{ exclude: { Browser: ["Safari", "Chrome"] } }]);
    expect(engine.isValidRow(row({ Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ Browser: "Chrome" }))).toBe(false);
  });

  it("requires all keys of one rule to match (AND)", () => {
    const engine = engineWith([{ exclude: { OS: "Linux", Browser: "Safari" } }]);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Chrome" }))).toBe(true);
    expect(engine.isValidRow(row({ OS: "Windows", Browser: "Safari" }))).toBe(true);
  });

  it("combines array and scalar keys in one rule", () => {
    const engine = engineWith([{ exclude: { OS: ["Linux", "Windows"], Browser: "Safari" } }]);
    expect(engine.isValidRow(row({ OS: "Windows", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Windows", Browser: "Chrome" }))).toBe(true);
  });

  it("invalidates when any exclude rule matches", () => {
    const engine = engineWith([
      { exclude: { OS: "Linux" } },
      { exclude: { Browser: "Safari" } },
    ]);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Chrome" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Windows", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Windows", Browser: "Chrome" }))).toBe(true);
  });
});

describe("constraint engine: require", () => {
  it("enforces if => then for rows where if matches", () => {
    const engine = engineWith([
      { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
    ]);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "USD" }))).toBe(true);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "VND" }))).toBe(false);
  });

  it("allows any then value when if does not match", () => {
    const engine = engineWith([
      { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
    ]);
    expect(engine.isValidRow(row({ Plan: "Pro", Currency: "VND" }))).toBe(true);
    expect(engine.isValidRow(row({ Plan: "Pro", Currency: "USD" }))).toBe(true);
  });

  it("supports arrays in if and then", () => {
    const engine = engineWith([
      {
        require: {
          if: { Plan: ["Free", "Pro"] },
          then: { Currency: ["USD", "VND"], Browser: "Chrome" },
        },
      },
    ]);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "USD", Browser: "Chrome" }))).toBe(true);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "EUR" }))).toBe(false);
    expect(engine.isValidRow(row({ Plan: "Free", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ Plan: "Pro", Currency: "USD", Browser: "Safari" }))).toBe(false);
  });

  it("requires all then keys to hold (AND)", () => {
    const engine = engineWith([
      { require: { if: { Plan: "Free" }, then: { Currency: "USD", Browser: "Chrome" } } },
    ]);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "USD", Browser: "Chrome" }))).toBe(true);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "USD", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "VND", Browser: "Chrome" }))).toBe(false);
  });

  it("requires all if keys to match before implication applies", () => {
    const engine = engineWith([
      { require: { if: { Plan: "Free", Browser: "Chrome" }, then: { Currency: "USD" } } },
    ]);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "VND", Browser: "Chrome" }))).toBe(false);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "VND", Browser: "Safari" }))).toBe(true);
    expect(engine.isValidRow(row({ Plan: "Pro", Currency: "VND", Browser: "Chrome" }))).toBe(true);
  });

  it("combines exclude and require rules", () => {
    const engine = engineWith([
      { exclude: { OS: "Linux", Browser: "Safari" } },
      { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
    ]);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Safari" }))).toBe(false);
    expect(engine.isValidRow(row({ Plan: "Free", Currency: "VND" }))).toBe(false);
    expect(engine.isValidRow(row({ OS: "Linux", Browser: "Chrome", Plan: "Pro", Currency: "VND" }))).toBe(true);
  });
});

describe("extendability", () => {
  it("returns true and first deterministic completion when unconstrained", () => {
    const engine = engineWith([]);
    expect(engine.isExtendable({})).toBe(true);
    expect(engine.findCompletion({ Currency: "VND" })).toEqual({
      OS: "Windows",
      Browser: "Chrome",
      Plan: "Free",
      Currency: "VND",
    });
  });

  it("returns false when a partial assignment has no legal completion", () => {
    const engine = engineWith([{ exclude: { OS: "Linux", Browser: "Safari" } }]);
    expect(engine.isExtendable({ OS: "Linux", Browser: "Safari" })).toBe(false);
    expect(engine.findCompletion({ OS: "Linux", Browser: "Safari" })).toBeUndefined();
    expect(engine.isExtendable({ OS: "Linux" })).toBe(true);
  });

  it("returns false when only completion violates an implication", () => {
    const engine = engineWith([
      { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
    ]);
    expect(engine.isExtendable({ Plan: "Free", Currency: "VND" })).toBe(false);
    expect(engine.isExtendable({ Plan: "Free" })).toBe(true);
    expect(engine.findCompletion({ Plan: "Free" })?.Currency).toBe("USD");
    expect(engine.findCompletion({ Plan: "Pro", Currency: "VND" })?.Currency).toBe("VND");
  });

  it("backtracks across multiple unassigned parameters", () => {
    const engine = engineWith([
      { exclude: { OS: "Windows", Browser: "Safari" } },
      { require: { if: { Browser: "Safari" }, then: { Plan: "Pro" } } },
      { exclude: { Plan: "Pro", Currency: "VND" } },
    ]);
    expect(engine.isExtendable({ OS: "Windows" })).toBe(true);
    expect(engine.findCompletion({ OS: "Windows" })).toEqual({
      OS: "Windows",
      Browser: "Chrome",
      Plan: "Free",
      Currency: "USD",
    });
    expect(engine.isExtendable({ Browser: "Safari", Plan: "Free" })).toBe(false);
    expect(engine.isExtendable({ Browser: "Safari", Currency: "VND" })).toBe(false);
    expect(engine.findCompletion({ Browser: "Safari" })?.Plan).toBe("Pro");
  });

  it("does not mutate the supplied partial assignment", () => {
    const engine = engineWith([]);
    const partial = { OS: "Linux" };
    engine.isExtendable(partial);
    expect(partial).toEqual({ OS: "Linux" });
  });
});
