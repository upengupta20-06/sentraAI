import { useEffect } from "react";

export function useTitle(title, suffix = "SentraAI") {
  useEffect(() => {
    document.title = suffix ? `${title} – ${suffix}` : title;
  }, [title, suffix]);
}
