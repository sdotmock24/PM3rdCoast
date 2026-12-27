import { authEnabled } from "../auth";
import type { Api } from "../types";
import { httpApi } from "./httpApi";
import { createMockApi } from "./mockApi";

/** Real API when the build has Cognito config (deployed site); mock data otherwise (npm run dev). */
export const usingMock = !authEnabled;
export const api: Api = authEnabled ? httpApi : createMockApi();
