import { safeLocalStorage } from "../storage";
import { STORAGE_KEYS } from "@/config";

// Helper function to check if Extab API should be used
// License check removed - always available if enabled
export async function shouldUseExtabAPI(): Promise<boolean> {
  try {
    // Check if Extab API is enabled in localStorage
    const extabApiEnabled =
      safeLocalStorage.getItem(STORAGE_KEYS.EXTAB_API_ENABLED) === "true";
    return extabApiEnabled;
  } catch (error) {
    console.warn("Failed to check Extab API availability:", error);
    return false;
  }
}
