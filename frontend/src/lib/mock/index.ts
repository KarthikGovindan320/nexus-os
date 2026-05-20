// ─── Mock Mode Entry Point ───
// Toggle via NEXT_PUBLIC_MOCK_MODE=true in environment.
// Provides a complete in-memory backend for interactive demos and unit tests.

export const isMockMode = process.env.NEXT_PUBLIC_MOCK_MODE === "true";

export {
  handleMockRequest,
  setMockUser,
  getMockUser,
  resetMockState,
  setMockDelay,
} from "./handlers";
