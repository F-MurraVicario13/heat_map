const SETUP_HINT =
  "Supabase is reachable, but the CityPulse schema is missing. Run the SQL in supabase/migrations and seed the tables before using the app.";

export function getSupabaseErrorMessage(error, fallbackMessage) {
  if (!error) {
    return fallbackMessage;
  }

  if (error.code === "PGRST205" || error.code === "PGRST202") {
    return SETUP_HINT;
  }

  if (typeof error.message === "string" && error.message.includes("fetch failed")) {
    return "Could not reach Supabase. Check your internet connection and project URL.";
  }

  return error.message || fallbackMessage;
}

export function isSupabaseSetupError(error) {
  return error?.code === "PGRST205" || error?.code === "PGRST202";
}
