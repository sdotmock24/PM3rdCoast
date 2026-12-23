import { createMockApi } from "./mockApi";
import type { Api } from "../types";

// Phase 2: when VITE_API_URL is set, return an HTTP client that sends the Cognito JWT.
export const api: Api = createMockApi();
