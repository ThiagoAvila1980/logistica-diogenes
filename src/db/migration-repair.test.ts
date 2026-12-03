import { describe, expect, it } from "vitest";
import {
  isBenignDuplicate,
  migrationAction,
} from "../../scripts/db-repair-journal.mjs";

describe("migrationAction", () => {
  it("não reaplica migration cujo hash já está no banco", () => {
    expect(migrationAction({ registered: true, alreadyPresent: true })).toBe("skip");
    expect(migrationAction({ registered: true, alreadyPresent: false })).toBe("skip");
  });

  it("só registra o hash quando a tabela já existe", () => {
    expect(migrationAction({ registered: false, alreadyPresent: true })).toBe("register");
  });

  it("aplica o SQL quando o objeto ainda não existe", () => {
    expect(migrationAction({ registered: false, alreadyPresent: false })).toBe("apply");
  });
});

describe("isBenignDuplicate", () => {
  it("trata relação, tipo e coluna duplicados como já aplicados", () => {
    expect(isBenignDuplicate({ code: "42P07" })).toBe(true);
    expect(isBenignDuplicate({ code: "42710" })).toBe(true);
    expect(isBenignDuplicate({ code: "42701" })).toBe(true);
    expect(isBenignDuplicate({ code: "42P01" })).toBe(false);
    expect(isBenignDuplicate(null)).toBe(false);
  });
});
