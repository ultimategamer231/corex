// What a column of an Excel list can be. Apart from lib/import.ts, so the browser does not
// load the file reader.
export const IMPORT_FIELDS = {
  first_name: "First name",
  last_name: "Last name",
  full_name: "First and last name together",
  phone: "Phone",
  gender: "Gender",
  birth_date: "Birthday",
  address: "Address",
  joined_on: "Member since",
  departments: "Department",
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;
export const isImportField = (value: unknown): value is ImportField =>
  typeof value === "string" && Object.hasOwn(IMPORT_FIELDS, value);
