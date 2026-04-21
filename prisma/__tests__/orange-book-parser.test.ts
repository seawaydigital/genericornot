import { describe, it, expect } from "vitest";
import { parseOrangeBookRow, ORANGE_BOOK_HEADER } from "../orange-book-parser";

describe("parseOrangeBookRow", () => {
  const header = ORANGE_BOOK_HEADER;

  it("parses a valid Rx row", () => {
    // Real Orange Book columns (tilde-delimited): Ingredient~DF;Route~Trade_Name~Applicant~Strength~Appl_Type~Appl_No~Product_No~TE_Code~Approval_Date~RLD~RS~Type~Applicant_Full_Name
    const row =
      "ATORVASTATIN CALCIUM~TABLET;ORAL~LIPITOR~PFIZER~10MG~N~020702~001~AB~Dec 17, 1996~Yes~Yes~RX~PFIZER IRELAND PHARMACEUTICALS";
    const result = parseOrangeBookRow(row, header);
    expect(result).not.toBeNull();
    expect(result!.applNo).toBe("020702");
    expect(result!.productNo).toBe("001");
    expect(result!.activeIngredient).toBe("ATORVASTATIN CALCIUM");
    expect(result!.strength).toBe("10MG");
    expect(result!.dosageForm).toBe("TABLET");
    expect(result!.route).toBe("ORAL");
    expect(result!.tradeName).toBe("LIPITOR");
    expect(result!.applicant).toBe("PFIZER");
    expect(result!.teCode).toBe("AB");
    expect(result!.abRating).toBe("AB");
    expect(result!.rld).toBe(true);
    expect(result!.marketingStatus).toBe("Prescription");
    expect(result!.approvalDate?.getUTCFullYear()).toBe(1996);
  });

  it("strips numeric suffix from TE code to derive abRating", () => {
    const row =
      "WARFARIN SODIUM~TABLET;ORAL~COUMADIN~BMS~5MG~N~009218~020~AB1~Jul 01, 1997~No~No~RX~BRISTOL";
    const result = parseOrangeBookRow(row, header);
    expect(result!.teCode).toBe("AB1");
    expect(result!.abRating).toBe("AB");
  });

  it("returns null abRating when TE code is empty", () => {
    const row =
      "SOMETHING~TABLET;ORAL~BRAND~APPL~1MG~N~999999~001~~Jan 01, 2000~No~No~RX~FULL NAME";
    const result = parseOrangeBookRow(row, header);
    expect(result!.teCode).toBeNull();
    expect(result!.abRating).toBeNull();
  });

  it("normalizes 'Approved Prior to Jan 1, 1982' to null date", () => {
    const row =
      "ASPIRIN~TABLET;ORAL~BAYER~BAYER~325MG~N~000001~001~AA~Approved Prior to Jan 1, 1982~No~No~OTC~BAYER FULL";
    const result = parseOrangeBookRow(row, header);
    expect(result!.approvalDate).toBeNull();
  });

  it("maps Type field to marketingStatus", () => {
    const rx =
      "DRUG~TABLET;ORAL~BRAND~APPL~1MG~N~111111~001~AB~Jan 01, 2000~No~No~RX~FULL";
    const otc =
      "DRUG~TABLET;ORAL~BRAND~APPL~1MG~N~222222~001~AB~Jan 01, 2000~No~No~OTC~FULL";
    const discn =
      "DRUG~TABLET;ORAL~BRAND~APPL~1MG~N~333333~001~AB~Jan 01, 2000~No~No~DISCN~FULL";
    expect(parseOrangeBookRow(rx, header)!.marketingStatus).toBe("Prescription");
    expect(parseOrangeBookRow(otc, header)!.marketingStatus).toBe("OTC");
    expect(parseOrangeBookRow(discn, header)!.marketingStatus).toBe("Discontinued");
  });

  it("preserves combo ingredients as-is", () => {
    const row =
      "AMLODIPINE BESYLATE; ATORVASTATIN CALCIUM~TABLET;ORAL~CADUET~PFIZER~2.5MG;10MG~N~021540~001~AB~Jan 30, 2004~Yes~Yes~RX~PFIZER";
    const result = parseOrangeBookRow(row, header);
    expect(result!.activeIngredient).toBe("AMLODIPINE BESYLATE; ATORVASTATIN CALCIUM");
    expect(result!.strength).toBe("2.5MG;10MG");
  });

  it("returns null for wrong column count (malformed row)", () => {
    const row = "ATORVASTATIN~TABLET";
    expect(parseOrangeBookRow(row, header)).toBeNull();
  });

  it("trims whitespace from each field", () => {
    const row =
      "  ATORVASTATIN CALCIUM ~ TABLET;ORAL ~ LIPITOR ~ PFIZER ~ 10MG ~N~020702~001~AB~Dec 17, 1996~Yes~Yes~RX~PFIZER ";
    const result = parseOrangeBookRow(row, header);
    expect(result!.activeIngredient).toBe("ATORVASTATIN CALCIUM");
    expect(result!.tradeName).toBe("LIPITOR");
  });

  it("interprets RLD='Yes' as true, anything else as false", () => {
    const header = ORANGE_BOOK_HEADER;
    const yes =
      "DRUG~TABLET;ORAL~BRAND~APPL~1MG~N~111111~001~AB~Jan 01, 2000~Yes~No~RX~FULL";
    const no =
      "DRUG~TABLET;ORAL~BRAND~APPL~1MG~N~222222~001~AB~Jan 01, 2000~No~No~RX~FULL";
    expect(parseOrangeBookRow(yes, header)!.rld).toBe(true);
    expect(parseOrangeBookRow(no, header)!.rld).toBe(false);
  });
});
