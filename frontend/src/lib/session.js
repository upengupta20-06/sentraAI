import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export function useSession() {
  const { data, isPending, error } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return (await api.get("/auth/me")).user;
      } catch (reason) {
        if (reason.status === 401) return null;
        throw reason;
      }
    },
    staleTime: 5 * 60 * 1000,
  });
  return {
    user: data || null,
    loading: isPending,
    error,
    canEdit: data?.role === "admin" || data?.role === "agent",
    isAdmin: data?.role === "admin",
  };
}

export function useSignOut() {
  const client = useQueryClient();
  return async () => {
    await api.post("/auth/logout");
    // Setting this first sends the page to the sign-in screen. The rest of the
    // cache goes too, so the next person on this computer sees none of it.
    client.setQueryData(["me"], null);
    client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== "me" });
  };
}
