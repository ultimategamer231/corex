import { product } from "./product";

export const { runAction, createMemberUser } = product;

export { ActionError, dbMessage, found, must } from "@corex/product/errors";
export { formObject, isoDate, optionalText, requiredText, uuid } from "@corex/product/fields";

/** The database takes null here; the generated types do not know that. */
export const orNull = <T>(value: T | null | undefined): T => (value ?? null) as T;
