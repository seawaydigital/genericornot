export const ORANGE_BOOK_HEADER = [
  "Ingredient",
  "DF_Route",
  "Trade_Name",
  "Applicant",
  "Strength",
  "Appl_Type",
  "Appl_No",
  "Product_No",
  "TE_Code",
  "Approval_Date",
  "RLD",
  "RS",
  "Type",
  "Applicant_Full_Name",
] as const;

export interface FdaDrugRecord {
  applNo: string;
  productNo: string;
  activeIngredient: string;
  strength: string;
  dosageForm: string;
  route: string;
  teCode: string | null;
  abRating: string | null;
  rld: boolean;
  applicant: string;
  tradeName: string | null;
  marketingStatus: string;
  approvalDate: Date | null;
}

const TYPE_MAP: Record<string, string> = {
  RX: "Prescription",
  OTC: "OTC",
  DISCN: "Discontinued",
};

function stripNumericSuffix(teCode: string): string {
  // "AB1" → "AB"; "AB"  → "AB"; "AP2" → "AP"
  return teCode.replace(/\d+$/, "");
}

function parseApprovalDate(raw: string): Date | null {
  if (!raw || raw.startsWith("Approved Prior")) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseOrangeBookRow(
  line: string,
  header: readonly string[] = ORANGE_BOOK_HEADER,
): FdaDrugRecord | null {
  const parts = line.split("~").map((s) => s.trim());
  if (parts.length !== header.length) return null;

  const [
    ingredient,
    dfRoute,
    tradeName,
    applicant,
    strength,
    ,            // Appl_Type (unused)
    applNo,
    productNo,
    teCodeRaw,
    approvalDateRaw,
    rldRaw,
    ,            // RS (unused)
    type,
    ,            // Applicant_Full_Name (unused)
  ] = parts;

  const [dosageForm = "", route = ""] = dfRoute.split(";").map((s) => s.trim());
  const teCode = teCodeRaw === "" ? null : teCodeRaw;
  const abRating = teCode ? stripNumericSuffix(teCode) : null;

  return {
    applNo,
    productNo,
    activeIngredient: ingredient,
    strength,
    dosageForm,
    route,
    teCode,
    abRating,
    rld: rldRaw === "Yes",
    applicant,
    tradeName: tradeName === "" ? null : tradeName,
    marketingStatus: TYPE_MAP[type] ?? type,
    approvalDate: parseApprovalDate(approvalDateRaw),
  };
}
