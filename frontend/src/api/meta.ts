import { request } from "../lib/http";
import type { PublicConfig } from "../types";

export function fetchPublicConfig(): Promise<PublicConfig> {
  return request<PublicConfig>("/config");
}
