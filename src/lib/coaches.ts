import { Coach } from "./types";
import coachesCatalog from "./coaches-catalog.json";

const COACHES = coachesCatalog as Coach[];

export function buildInitialCoaches(): Coach[] {
  return COACHES.map((c) => ({ ...c }));
}
